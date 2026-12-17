from django.test import TestCase
from django.contrib.auth.models import User
from datetime import datetime, timedelta
from unittest.mock import patch
from django.utils import timezone
from django.utils.timezone import get_current_timezone
from rest_framework import status
from rest_framework.test import APITestCase
from rest_framework_simplejwt.tokens import AccessToken
from .models import CareMessageConfiguration, InvitationCode, Member
import base64
from rest_framework.test import APIRequestFactory
from .views import MemberViewSet
from attendance.models import Attendance
from services.models import Service
from church_site.defaults import default_site_content
from church_site.models import ChurchSiteContent


class QRCodeDataTests(TestCase):
    def test_qr_code_data_generated(self):
        # creating a member should automatically generate base64 QR data
        m = Member.objects.create(full_name="Test User")
        self.assertRegex(m.member_id, rf'^MEM-{timezone.now().year}-\d{{4}}$')
        self.assertIsNotNone(m.qr_code_data)
        # ensure it's valid PNG base64
        decoded = base64.b64decode(m.qr_code_data)
        self.assertTrue(decoded.startswith(b"\x89PNG"))

    def test_new_member_id_uses_published_custom_prefix(self):
        content = default_site_content()
        content['member_form_config']['member_id_prefix'] = 'YOUTH'
        ChurchSiteContent.objects.create(
            draft_content=content,
            published_content=content,
        )

        member = Member.objects.create(full_name='Custom Prefix User')

        self.assertEqual(
            member.member_id,
            f'YOUTH-{timezone.now().year}-0001',
        )

    def test_qr_code_api_returns_base64(self):
        m = Member.objects.create(full_name="API User")
        self.assertTrue(m.qr_code_data)

        # use API client so URL routing matches actual endpoints
        from rest_framework.test import APIClient
        client = APIClient()
        client.force_authenticate(
            user=User.objects.create_user(username='qr-reader', password='testpass123')
        )
        response = client.get(f'/api/members/{m.pk}/qr_code/')
        # The view is registered as a custom action on the router, 
        # so it's included via the simple router
        self.assertEqual(response.status_code, 200, msg=response.content if response.status_code != 200 else '')
        self.assertIn('qr_code_base64', response.data)


class ChronicAbsenteeEndpointTests(APITestCase):
    def setUp(self):
        user = User.objects.create_user(username='care-admin', password='testpass123', is_staff=True)
        self.client.force_authenticate(user=user)

    def test_endpoint_returns_members_absent_from_all_last_ten_sessions(self):
        now = timezone.make_aware(
            datetime(2026, 11, 29, 12, 0),
            get_current_timezone(),
        )
        chronic_absentee = Member.objects.create(full_name='Chronic Absentee')
        recent_absentee = Member.objects.create(full_name='Nine Session Absentee')

        for session_number in range(10):
            service = Service.objects.create(
                name=f'Service {session_number}',
                date=now.date() - timedelta(days=10 - session_number),
                start_time='10:00:00',
                end_time='11:00:00',
            )
            Attendance.objects.create(
                member=chronic_absentee,
                service=service,
                status='absent',
            )
            if session_number < 9:
                Attendance.objects.create(
                    member=recent_absentee,
                    service=service,
                    status='absent',
                )

        for name, service_date, end_time in (
            ('Unended Today', now.date(), '13:00:00'),
            ('Future Service', now.date() + timedelta(days=1), '11:00:00'),
        ):
            service = Service.objects.create(
                name=name,
                date=service_date,
                start_time='10:00:00',
                end_time=end_time,
            )
            Attendance.objects.create(
                member=chronic_absentee,
                service=service,
                status='absent',
            )

        with patch('django.utils.timezone.localtime', return_value=now):
            response = self.client.get('/api/members/with_ten_absences/')

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['threshold'], 10)
        self.assertEqual(response.data['count'], 1)
        self.assertEqual(
            [member['id'] for member in response.data['members']],
            [chronic_absentee.id],
        )

    def test_endpoint_returns_no_absentees_when_fewer_than_ten_sessions_exist(self):
        now = timezone.make_aware(
            datetime(2026, 11, 29, 12, 0),
            get_current_timezone(),
        )
        member = Member.objects.create(full_name='Absentee')
        for session_number in range(9):
            service = Service.objects.create(
                name=f'Service {session_number}',
                date=now.date() - timedelta(days=10 - session_number),
                start_time='10:00:00',
                end_time='11:00:00',
            )
            Attendance.objects.create(
                member=member,
                service=service,
                status='absent',
            )

        with patch('django.utils.timezone.localtime', return_value=now):
            response = self.client.get('/api/members/with_ten_absences/')

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['threshold'], 10)
        self.assertEqual(response.data['count'], 0)
        self.assertEqual(response.data['members'], [])


class CareWhatsAppMessageTests(APITestCase):
    def setUp(self):
        user = User.objects.create_user(
            username='care-whatsapp-admin',
            password='testpass123',
            is_staff=True,
        )
        self.client.force_authenticate(user=user)
        self.now = timezone.make_aware(
            datetime(2026, 11, 29, 12, 0),
            get_current_timezone(),
        )
        self.member = Member.objects.create(
            full_name='Grace Example',
            member_id='CARE-WHATSAPP-001',
            phone='0501234567',
        )

    def create_chronic_absence_records(self):
        for session_number in range(10):
            service = Service.objects.create(
                name=f'Care Follow-up Service {session_number}',
                date=self.now.date() - timedelta(days=10 - session_number),
                start_time='10:00:00',
                end_time='11:00:00',
            )
            Attendance.objects.create(
                member=self.member,
                service=service,
                status='absent',
            )

    def test_admin_can_load_and_update_message_template(self):
        response = self.client.get('/api/members/care_message_config/')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIn('{first_name}', response.data['message_template'])

        updated_template = 'Hello {first_name}, we missed you at {church_name}.'
        response = self.client.put(
            '/api/members/care_message_config/',
            {'message_template': updated_template},
            format='json',
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['message_template'], updated_template)

        response = self.client.put(
            '/api/members/care_message_config/',
            {'message_template': 'Hello {unknown_field}'},
            format='json',
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('message_template', response.data)

    def test_prepares_prefilled_chat_for_current_chronic_absentee(self):
        self.create_chronic_absence_records()
        CareMessageConfiguration.objects.create(
            id=1,
            message_template='Hello {first_name} ({member_id}), {absence_count}/{threshold}.',
        )

        with patch('members.views.timezone.localtime', return_value=self.now):
            response = self.client.post(
                f'/api/members/{self.member.id}/prepare_care_whatsapp/'
            )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(
            response.data['whatsapp_url'],
            'https://wa.me/233501234567?text=Hello%20Grace%20%28CARE-WHATSAPP-001%29%2C%2010%2F10.',
        )
        self.assertEqual(
            response.data['whatsapp_web_url'],
            'https://web.whatsapp.com/send?phone=233501234567&text=Hello%20Grace%20%28CARE-WHATSAPP-001%29%2C%2010%2F10.',
        )

    def test_refuses_to_prepare_chat_for_member_who_is_not_chronically_absent(self):
        with patch('members.views.timezone.localtime', return_value=self.now):
            response = self.client.post(
                f'/api/members/{self.member.id}/prepare_care_whatsapp/'
            )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)


class InvitationRoleTests(APITestCase):
    def create_invitation(self, code, role):
        return InvitationCode.objects.create(
            code=code,
            email=f'{code}@example.com',
            role=role,
            expires_at=timezone.now() + timedelta(days=1),
        )

    def registration_payload(self, username, email, code):
        return {
            'username': username,
            'email': email,
            'password': 'StrongPassword123!',
            'password_confirm': 'StrongPassword123!',
            'invitation_code': code,
            'role': 'admin',
        }

    def test_staff_role_comes_from_invitation_not_registration_payload(self):
        self.create_invitation('staff-invite', InvitationCode.Role.STAFF)

        response = self.client.post(
            '/api/auth/register/',
            self.registration_payload('new-staff', 'staff-invite@example.com', 'staff-invite'),
            format='json',
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        user = User.objects.get(username='new-staff')
        self.assertFalse(user.is_staff)
        self.assertFalse(AccessToken(response.data['tokens']['access'])['is_staff'])

        replay_response = self.client.post(
            '/api/auth/register/',
            self.registration_payload('staff-replay', 'staff-invite@example.com', 'staff-invite'),
            format='json',
        )
        self.assertEqual(replay_response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertFalse(User.objects.filter(username='staff-replay').exists())

    def test_admin_role_is_granted_only_by_admin_invitation(self):
        self.create_invitation('admin-invite', InvitationCode.Role.ADMIN)

        response = self.client.post(
            '/api/auth/register/',
            self.registration_payload('new-admin', 'admin-invite@example.com', 'admin-invite'),
            format='json',
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        user = User.objects.get(username='new-admin')
        self.assertTrue(user.is_staff)
        self.assertTrue(AccessToken(response.data['tokens']['access'])['is_staff'])

        login_response = self.client.post(
            '/api/token/',
            {'username': 'new-admin', 'password': 'StrongPassword123!'},
            format='json',
        )
        self.assertEqual(login_response.status_code, status.HTTP_200_OK)
        self.assertTrue(AccessToken(login_response.data['access'])['is_staff'])

    def test_admin_can_create_staff_or_admin_invitations(self):
        admin = User.objects.create_user(username='invitation-admin', password='testpass123', is_staff=True)
        self.client.force_authenticate(user=admin)
        expires_at = (timezone.now() + timedelta(days=1)).isoformat()

        for role in (InvitationCode.Role.STAFF, InvitationCode.Role.ADMIN):
            response = self.client.post(
                '/api/members/invitations/',
                {'email': f'new-{role}@example.com', 'expires_at': expires_at, 'role': role},
                format='json',
            )

            self.assertEqual(response.status_code, status.HTTP_201_CREATED)
            self.assertEqual(response.data['role'], role)

    def test_staff_can_use_member_operations_but_not_admin_apis(self):
        staff_user = User.objects.create_user(username='staff-user', password='testpass123')
        self.client.force_authenticate(user=staff_user)

        self.assertEqual(self.client.get('/api/members/').status_code, status.HTTP_200_OK)
        self.assertEqual(self.client.get('/api/members/invitations/').status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(self.client.get('/api/members/care_message_config/').status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(self.client.get('/api/site/editor/').status_code, status.HTTP_403_FORBIDDEN)

