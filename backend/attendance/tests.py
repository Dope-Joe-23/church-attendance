from datetime import timedelta

from django.contrib.auth import get_user_model
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from members.models import Member, MemberSelfCheckinLink
from services.models import CheckinLocation, CheckinVerificationQR, Service
from attendance.models import Attendance


def make_service(**overrides):
    now = timezone.localtime()
    defaults = {
        'name': 'Sunday Service',
        'date': now.date(),
        'start_time': now.replace(microsecond=0).time(),
        'end_time': (now + timedelta(hours=1)).replace(microsecond=0).time(),
    }
    defaults.update(overrides)
    return Service.objects.create(**defaults)


class PublicCheckInInfoTests(APITestCase):
    """GET /api/public/checkin/?token=..."""

    def setUp(self):
        self.service = make_service()
        self.token = self.service.get_or_create_checkin_token()

    def test_valid_token_returns_service_info(self):
        resp = self.client.get(f'/api/public/checkin/?token={self.token}')
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertTrue(resp.data['valid'])
        self.assertEqual(resp.data['service']['name'], 'Sunday Service')
        self.assertIn('checkin_open', resp.data)
        self.assertIn('church_name', resp.data)

    def test_invalid_token_rejected(self):
        resp = self.client.get('/api/public/checkin/?token=not-a-real-token')
        self.assertEqual(resp.status_code, status.HTTP_404_NOT_FOUND)
        self.assertFalse(resp.data['valid'])

    def test_missing_token_rejected(self):
        resp = self.client.get('/api/public/checkin/')
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)

    def test_recurring_template_rejected(self):
        parent = Service.objects.create(
            name='Weekly Template',
            date=None,
            start_time='09:00:00',
            is_recurring=True,
            recurrence_pattern='weekly',
        )
        token = parent.get_or_create_checkin_token()
        resp = self.client.get(f'/api/public/checkin/?token={token}')
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)

    def test_get_info_with_member_id_returns_confirmation(self):
        Member.objects.create(
            member_id='WIS-2026-0001',
            full_name='Test Member',
            is_visitor=False,
        )
        resp = self.client.get(f'/api/public/checkin/?token={self.token}&member_id=0001')
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertEqual(resp.data['member_match']['full_name'], 'Test Member')
        self.assertEqual(resp.data['member_match']['member_id'], 'WIS-2026-0001')

    def test_attendance_counts_by_member_returns_grouped_counts(self):
        member = Member.objects.create(full_name='Attending Member')
        other_member = Member.objects.create(full_name='Other Member')
        second_service = make_service(date=self.service.date + timedelta(days=7))
        Attendance.objects.create(member=member, service=self.service, status='present')
        Attendance.objects.create(member=member, service=second_service, status='absent')
        Attendance.objects.create(member=other_member, service=self.service, status='present')

        resp = self.client.get('/api/attendance/counts_by_member/')

        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertEqual(resp.data, {
            str(member.id): 2,
            str(other_member.id): 1,
        })

    def test_get_info_with_member_id_no_match(self):
        resp = self.client.get(f'/api/public/checkin/?token={self.token}&member_id=9999')
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertIn('error', resp.data['member_match'])

    def test_get_info_without_member_id_has_no_match(self):
        resp = self.client.get(f'/api/public/checkin/?token={self.token}')
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertIsNone(resp.data['member_match'])

    def test_search_matches_member_name_and_id_in_one_query(self):
        Member.objects.create(
            member_id='WIS-2026-0001',
            full_name='Test Member',
            is_visitor=False,
        )

        name_resp = self.client.get(
            f'/api/public/checkin/?token={self.token}&search=Test'
        )
        id_resp = self.client.get(
            f'/api/public/checkin/?token={self.token}&search=0001'
        )

        self.assertEqual(name_resp.data['search_results'][0]['member_id'], 'WIS-2026-0001')
        self.assertEqual(id_resp.data['search_results'][0]['member_id'], 'WIS-2026-0001')


class PublicCheckInSubmitTests(APITestCase):
    """POST /api/public/checkin/"""

    def setUp(self):
        self.member = Member.objects.create(
            member_id='WIS-2026-0001',
            full_name='Test Member',
            is_visitor=False,
        )
        self.service = make_service()
        self.token = self.service.get_or_create_checkin_token()
        self.verification_code = CheckinVerificationQR.get_active().token
        self.location = CheckinLocation.objects.create(
            latitude=5,
            longitude=-0.2,
            radius_meters=50,
        )

    def post_checkin_request(self, path, data, include_gps=True, **kwargs):
        if include_gps:
            data = {'latitude': 5, 'longitude': -0.2, **data}
        return self.client.post(path, data, **kwargs)

    def test_checkin_success_creates_attendance(self):
        resp = self.post_checkin_request(
            '/api/public/checkin/',
            {'token': self.token, 'member_id': 'WIS-2026-0001', 'verification_code': self.verification_code},
            format='json',
        )
        self.assertEqual(resp.status_code, status.HTTP_201_CREATED)
        self.assertTrue(resp.data['success'])
        self.member.refresh_from_db()
        self.assertEqual(self.member.consecutive_absences, 0)
        self.assertEqual(self.member.last_attendance_date, timezone.now().date())

    def test_checkin_duplicate_not_created_twice(self):
        self.post_checkin_request(
            '/api/public/checkin/',
            {'token': self.token, 'member_id': 'WIS-2026-0001', 'verification_code': self.verification_code},
            format='json',
        )
        resp = self.post_checkin_request(
            '/api/public/checkin/',
            {'token': self.token, 'member_id': 'WIS-2026-0001', 'verification_code': self.verification_code},
            format='json',
        )
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertFalse(resp.data['success'])
        self.assertIn('already checked in', resp.data['message'])

    def test_checkin_member_not_found(self):
        resp = self.post_checkin_request(
            '/api/public/checkin/',
            {
                'token': self.token,
                'member_id': 'DOES-NOT-EXIST',
                'verification_code': self.verification_code,
            },
            format='json',
        )
        self.assertEqual(resp.status_code, status.HTTP_404_NOT_FOUND)

    def test_checkin_missing_member_id(self):
        resp = self.post_checkin_request(
            '/api/public/checkin/',
            {'token': self.token, 'member_id': '', 'verification_code': self.verification_code},
            format='json',
        )
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)

    def test_checkin_visitor_blocked(self):
        visitor = Member.objects.create(
            member_id='VISITOR-1',
            full_name='Visitor',
            is_visitor=True,
        )
        resp = self.post_checkin_request(
            '/api/public/checkin/',
            {'token': self.token, 'member_id': 'VISITOR-1', 'verification_code': self.verification_code},
            format='json',
        )
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('visitor', resp.data['message'].lower())

    def test_checkin_window_closed(self):
        # Service happened two days ago — outside the grace window
        self.service.date = timezone.now().date() - timedelta(days=2)
        self.service.save()
        resp = self.post_checkin_request(
            '/api/public/checkin/',
            {'token': self.token, 'member_id': 'WIS-2026-0001', 'verification_code': self.verification_code},
            format='json',
        )
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('checkin_message', resp.data)

    def test_checkin_after_attendance_taken_blocked(self):
        # Simulate staff having marked attendance (manual/auto)
        from attendance.models import Attendance

        Attendance.objects.create(
            member=self.member,
            service=self.service,
            status='present',
            marked_by='manual',
        )
        resp = self.post_checkin_request(
            '/api/public/checkin/',
            {'token': self.token, 'member_id': 'WIS-2026-0001', 'verification_code': self.verification_code},
            format='json',
        )
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('Attendance for this service has been taken', resp.data['message'])

    def test_checkin_by_last_four_digits(self):
        """Members can type only the last 4 digits of their ID (e.g. 0001)."""
        resp = self.post_checkin_request(
            '/api/public/checkin/',
            {'token': self.token, 'member_id': '0001', 'verification_code': self.verification_code},
            format='json',
        )
        self.assertEqual(resp.status_code, status.HTTP_201_CREATED)
        self.assertTrue(resp.data['success'])
        self.assertEqual(resp.data['member_name'], 'Test Member')

    def test_checkin_by_full_id_still_works(self):
        """Entering the full ID keeps working alongside the 4-digit shortcut."""
        resp = self.post_checkin_request(
            '/api/public/checkin/',
            {'token': self.token, 'member_id': 'wis-2026-0001', 'verification_code': self.verification_code},
            format='json',
        )
        self.assertEqual(resp.status_code, status.HTTP_201_CREATED)
        self.assertTrue(resp.data['success'])

    def test_checkin_by_last_four_collision_rejected(self):
        """When two members share the same last-4 digits, ask for the full ID."""
        from members.models import Member

        Member.objects.create(
            member_id='WIS-2025-0001',
            full_name='Other Member',
            is_visitor=False,
        )
        resp = self.post_checkin_request(
            '/api/public/checkin/',
            {'token': self.token, 'member_id': '0001', 'verification_code': self.verification_code},
            format='json',
        )
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('Multiple members', resp.data['error'])

    def test_checkin_by_last_four_no_match(self):
        resp = self.post_checkin_request(
            '/api/public/checkin/',
            {'token': self.token, 'member_id': '9999', 'verification_code': self.verification_code},
            format='json',
        )
        self.assertEqual(resp.status_code, status.HTTP_404_NOT_FOUND)

    def test_checkin_requires_current_verification_qr(self):
        resp = self.post_checkin_request(
            '/api/public/checkin/',
            {'token': self.token, 'member_id': 'WIS-2026-0001'},
            format='json',
        )
        self.assertEqual(resp.status_code, status.HTTP_403_FORBIDDEN)
        self.assertFalse(resp.data['success'])

    def test_checkin_rejects_an_invalid_verification_qr(self):
        resp = self.post_checkin_request(
            '/api/public/checkin/',
            {
                'token': self.token,
                'member_id': 'WIS-2026-0001',
                'verification_code': 'not-the-current-code',
            },
            format='json',
        )
        self.assertEqual(resp.status_code, status.HTTP_403_FORBIDDEN)

    def test_expired_verification_qr_is_rejected(self):
        qr = CheckinVerificationQR.get_active()
        expired_code = qr.token
        qr.expires_at = timezone.now() - timedelta(seconds=1)
        qr.save(update_fields=['expires_at'])

        resp = self.post_checkin_request(
            '/api/public/checkin/',
            {
                'token': self.token,
                'member_id': 'WIS-2026-0001',
                'verification_code': expired_code,
            },
            format='json',
        )

        self.assertEqual(resp.status_code, status.HTTP_403_FORBIDDEN)
        self.assertNotEqual(CheckinVerificationQR.get_active().token, expired_code)

    def test_checkin_requires_gps_coordinates(self):
        resp = self.post_checkin_request(
            '/api/public/checkin/',
            {
                'token': self.token,
                'member_id': 'WIS-2026-0001',
                'verification_code': self.verification_code,
            },
            include_gps=False,
            format='json',
        )
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('Location is required', resp.data['error'])

    def test_checkin_accepts_location_inside_configured_radius(self):
        resp = self.post_checkin_request(
            '/api/public/checkin/',
            {
                'token': self.token,
                'member_id': 'WIS-2026-0001',
                'verification_code': self.verification_code,
                'latitude': 5.00044,
            },
            format='json',
        )
        self.assertEqual(resp.status_code, status.HTTP_201_CREATED)
        self.assertTrue(resp.data['success'])

    def test_checkin_rejects_location_just_outside_configured_radius(self):
        resp = self.post_checkin_request(
            '/api/public/checkin/',
            {
                'token': self.token,
                'member_id': 'WIS-2026-0001',
                'verification_code': self.verification_code,
                'latitude': 5.00046,
            },
            format='json',
        )
        self.assertEqual(resp.status_code, status.HTTP_403_FORBIDDEN)
        self.assertIn('within 50 meters', resp.data['error'])
        self.assertFalse(Attendance.objects.filter(member=self.member, service=self.service).exists())

    def test_checkin_uses_updated_radius(self):
        self.location.radius_meters = 100
        self.location.save(update_fields=['radius_meters'])

        resp = self.post_checkin_request(
            '/api/public/checkin/',
            {
                'token': self.token,
                'member_id': 'WIS-2026-0001',
                'verification_code': self.verification_code,
                'latitude': 5.00046,
            },
            format='json',
        )

        self.assertEqual(resp.status_code, status.HTTP_201_CREATED)
        self.assertTrue(resp.data['success'])

    def test_checkin_fails_closed_when_church_location_is_not_configured(self):
        self.location.latitude = None
        self.location.longitude = None
        self.location.save(update_fields=['latitude', 'longitude'])

        resp = self.post_checkin_request(
            '/api/public/checkin/',
            {
                'token': self.token,
                'member_id': 'WIS-2026-0001',
                'verification_code': self.verification_code,
            },
            format='json',
        )
        self.assertEqual(resp.status_code, status.HTTP_503_SERVICE_UNAVAILABLE)
        self.assertIn('not configured', resp.data['error'])

    def test_checkin_rejects_invalid_gps_coordinates(self):
        resp = self.post_checkin_request(
            '/api/public/checkin/',
            {
                'token': self.token,
                'member_id': 'WIS-2026-0001',
                'verification_code': self.verification_code,
                'latitude': 91,
            },
            format='json',
        )
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('invalid location', resp.data['error'])


class PublicMemberCheckInTests(APITestCase):
    """Member-specific links reuse the public self check-in flow safely."""

    def setUp(self):
        self.member = Member.objects.create(
            member_id='WIS-2026-0101',
            full_name='Linked Member',
        )
        self.other_member = Member.objects.create(
            member_id='WIS-2026-0102',
            full_name='Other Member',
        )
        self.service = make_service()
        self.verification_code = CheckinVerificationQR.get_active().token
        CheckinLocation.objects.create(
            latitude=5,
            longitude=-0.2,
            radius_meters=50,
        )
        self.admin = get_user_model().objects.create_user(
            username='checkin-admin',
            password='test-password',
        )
        self.client.force_authenticate(user=self.admin)

    def create_link(self):
        response = self.client.post(
            f'/api/members/{self.member.id}/self_checkin_link/'
        )
        self.assertIn(response.status_code, (status.HTTP_200_OK, status.HTTP_201_CREATED))
        return response.data['url'].rsplit('/', 1)[-1], response

    def test_member_link_is_generated_as_a_hash_and_lists_open_sessions(self):
        token, response = self.create_link()
        link = MemberSelfCheckinLink.objects.get(member=self.member)

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response['Cache-Control'], 'no-store')
        self.assertNotEqual(link.token_hash, token)
        self.assertEqual(link.token_hash, MemberSelfCheckinLink.hash_token(token))

        info = self.client.get('/api/public/checkin/member/', {'token': token})
        self.assertEqual(info.status_code, status.HTTP_200_OK)
        self.assertEqual(info['Cache-Control'], 'no-store')
        self.assertEqual(info.data['member']['full_name'], self.member.full_name)
        self.assertEqual(
            [service['id'] for service in info.data['available_services']],
            [self.service.id],
        )

    def test_member_link_omits_completed_or_already_attended_sessions(self):
        attended_service = make_service(name='Already Attended')
        finalized_service = make_service(name='Finalized')
        Attendance.objects.create(
            member=self.member,
            service=attended_service,
            status='present',
        )
        Attendance.objects.create(
            member=self.other_member,
            service=finalized_service,
            status='present',
            marked_by='manual',
        )
        make_service(
            name='Outside Check-in Window',
            date=timezone.localdate() + timedelta(days=3),
        )
        token, _ = self.create_link()

        info = self.client.get('/api/public/checkin/member/', {'token': token})

        self.assertEqual(info.status_code, status.HTTP_200_OK)
        self.assertEqual(
            [service['id'] for service in info.data['available_services']],
            [self.service.id],
        )

    def test_member_link_checkin_uses_link_identity_not_submitted_member_id(self):
        token, _ = self.create_link()
        self.client.force_authenticate(user=None)

        response = self.client.post(
            '/api/public/checkin/member/',
            {
                'member_token': token,
                'service_id': self.service.id,
                'member_id': self.other_member.member_id,
                'verification_code': self.verification_code,
                'latitude': 5,
                'longitude': -0.2,
            },
            format='json',
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response['Cache-Control'], 'no-store')
        self.assertTrue(Attendance.objects.filter(
            member=self.member,
            service=self.service,
            status='present',
        ).exists())
        self.assertFalse(Attendance.objects.filter(
            member=self.other_member,
            service=self.service,
        ).exists())

    def test_reissuing_link_invalidates_the_previous_link(self):
        old_token, _ = self.create_link()
        new_token, response = self.create_link()

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(
            self.client.get('/api/public/checkin/member/', {'token': old_token}).status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(
            self.client.get('/api/public/checkin/member/', {'token': new_token}).status_code,
            status.HTTP_200_OK,
        )

    def test_revoked_link_cannot_load_or_submit_checkin(self):
        token, _ = self.create_link()
        self.client.delete(f'/api/members/{self.member.id}/self_checkin_link/')
        self.client.force_authenticate(user=None)

        info = self.client.get('/api/public/checkin/member/', {'token': token})
        response = self.client.post(
            '/api/public/checkin/member/',
            {
                'member_token': token,
                'service_id': self.service.id,
                'verification_code': self.verification_code,
                'latitude': 5,
                'longitude': -0.2,
            },
            format='json',
        )

        self.assertEqual(info.status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_link_management_requires_authentication_and_rejects_visitors(self):
        self.client.force_authenticate(user=None)
        unauthenticated = self.client.post(
            f'/api/members/{self.member.id}/self_checkin_link/'
        )
        self.assertEqual(unauthenticated.status_code, status.HTTP_401_UNAUTHORIZED)

        self.client.force_authenticate(user=self.admin)
        visitor = Member.objects.create(
            member_id='VISITOR-0103',
            full_name='Visitor',
            is_visitor=True,
        )
        response = self.client.post(
            f'/api/members/{visitor.id}/self_checkin_link/'
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
