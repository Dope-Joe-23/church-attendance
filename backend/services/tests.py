from io import StringIO
from datetime import datetime, timedelta
from unittest.mock import patch

from django.contrib.auth.models import User
from django.core.management import call_command
from django.utils import timezone
from django.utils.timezone import get_current_timezone
from rest_framework import status
from rest_framework.test import APITestCase
from django.test import TestCase

from attendance.models import Attendance
from members.models import Member
from .models import CheckinLocation, Service


class ServiceCheckinQRTests(APITestCase):
    """Admin endpoints: GET /services/{id}/checkin_qr/ and POST rotate_checkin_token"""

    def setUp(self):
        self.user = User.objects.create_user(username='admin', password='testpass123', is_staff=True)
        self.client.force_authenticate(user=self.user)
        self.service = Service.objects.create(
            name='Midweek Service',
            date=timezone.now().date(),
            start_time='18:00:00',
            end_time='20:00:00',
        )

    def test_checkin_qr_requires_authentication(self):
        self.client.force_authenticate(user=None)
        resp = self.client.get(f'/api/services/{self.service.id}/checkin_qr/')
        # DRF returns 401 (NotAuthenticated) when JWT/Session auth is configured
        self.assertEqual(resp.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_get_checkin_qr_returns_url_and_image(self):
        resp = self.client.get(f'/api/services/{self.service.id}/checkin_qr/')
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertIn('checkin_url', resp.data)
        self.assertIn('qr_code_image', resp.data)
        self.assertIn('qr_code_base64', resp.data)
        self.assertTrue(resp.data['checkin_url'].startswith('http'))

    def test_get_checkin_qr_generates_token_lazily(self):
        self.assertIsNone(self.service.checkin_token)
        self.client.get(f'/api/services/{self.service.id}/checkin_qr/')
        self.service.refresh_from_db()
        self.assertIsNotNone(self.service.checkin_token)

    def test_checkin_url_contains_token(self):
        resp = self.client.get(f'/api/services/{self.service.id}/checkin_qr/')
        self.service.refresh_from_db()
        self.assertIn(self.service.checkin_token, resp.data['checkin_url'])

    def test_rotate_checkin_token_invalidates_old_qr(self):
        first = self.client.get(f'/api/services/{self.service.id}/checkin_qr/').data
        self.service.refresh_from_db()
        old_token = self.service.checkin_token

        resp = self.client.post(f'/api/services/{self.service.id}/rotate_checkin_token/')
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.service.refresh_from_db()
        self.assertNotEqual(old_token, self.service.checkin_token)
        self.assertNotEqual(first['checkin_url'], resp.data['checkin_url'])
        self.assertIn('checkin_url', resp.data)

    def test_recurring_template_has_no_checkin_qr(self):
        parent = Service.objects.create(
            name='Weekly Template',
            date=None,
            start_time='09:00:00',
            is_recurring=True,
            recurrence_pattern='weekly',
        )
        resp = self.client.get(f'/api/services/{parent.id}/checkin_qr/')
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)

    def test_verification_qr_requires_authentication(self):
        self.client.force_authenticate(user=None)
        resp = self.client.get('/api/services/checkin_verification_qr/')
        self.assertEqual(resp.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_staff_can_use_service_qr_but_not_admin_checkin_settings(self):
        staff_user = User.objects.create_user(username='operations-staff', password='testpass123')
        self.client.force_authenticate(user=staff_user)

        service_qr = self.client.get(f'/api/services/{self.service.id}/checkin_qr/')
        verification_qr = self.client.get('/api/services/checkin_verification_qr/')
        location_settings = self.client.get('/api/services/checkin_location/')

        self.assertEqual(service_qr.status_code, status.HTTP_200_OK)
        self.assertEqual(verification_qr.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(location_settings.status_code, status.HTTP_403_FORBIDDEN)

    def test_verification_qr_is_global_and_can_rotate_period(self):
        first = self.client.get('/api/services/checkin_verification_qr/')
        self.assertEqual(first.status_code, status.HTTP_200_OK)
        self.assertIn('qr_code_image', first.data)
        self.assertEqual(first.data['rotation_period'], 'week')

        rotated = self.client.post(
            '/api/services/rotate_checkin_verification_qr/',
            {'rotation_period': 'month'},
            format='json',
        )
        self.assertEqual(rotated.status_code, status.HTTP_200_OK)
        self.assertEqual(rotated.data['rotation_period'], 'month')
        self.assertGreater(
            rotated.data['expires_at'],
            first.data['expires_at'],
        )

    def test_verification_qr_rejects_unknown_period(self):
        resp = self.client.post(
            '/api/services/rotate_checkin_verification_qr/',
            {'rotation_period': 'forever'},
            format='json',
        )
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)

    def test_add_instance_uses_parent_times_for_blank_optional_values(self):
        parent = Service.objects.create(
            name='Weekly Service',
            date=None,
            start_time='09:00:00',
            end_time='10:30:00',
            is_recurring=True,
            recurrence_pattern='weekly',
        )

        resp = self.client.post(
            f'/api/services/{parent.id}/add_instance/',
            {
                'date': '2030-01-06',
                'start_time': '',
                'end_time': '',
            },
            format='json',
        )

        self.assertEqual(resp.status_code, status.HTTP_201_CREATED)
        self.assertEqual(resp.data['instance']['start_time'], '09:00:00')
        self.assertEqual(resp.data['instance']['end_time'], '10:30:00')

    def test_add_instance_rejects_duplicate_date_and_start_time(self):
        parent = Service.objects.create(
            name='Weekly Service',
            date=None,
            start_time='09:00:00',
            end_time='10:30:00',
            is_recurring=True,
            recurrence_pattern='weekly',
        )
        payload = {
            'date': '2030-01-06',
            'start_time': '09:00:00',
            'end_time': '10:30:00',
        }

        first_response = self.client.post(
            f'/api/services/{parent.id}/add_instance/',
            payload,
            format='json',
        )
        duplicate_response = self.client.post(
            f'/api/services/{parent.id}/add_instance/',
            payload,
            format='json',
        )

        self.assertEqual(first_response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(duplicate_response.status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(
            Service.objects.filter(parent_service=parent, date='2030-01-06').count(),
            1,
        )

    def test_deleting_one_session_preserves_another_at_a_different_time(self):
        parent = Service.objects.create(
            name='Weekly Service',
            date=None,
            start_time='09:00:00',
            end_time='10:30:00',
            is_recurring=True,
            recurrence_pattern='weekly',
        )
        first = self.client.post(
            f'/api/services/{parent.id}/add_instance/',
            {'date': '2030-01-06', 'start_time': '09:00:00'},
            format='json',
        )
        second = self.client.post(
            f'/api/services/{parent.id}/add_instance/',
            {'date': '2030-01-06', 'start_time': '11:00:00'},
            format='json',
        )

        self.assertEqual(first.status_code, status.HTTP_201_CREATED)
        self.assertEqual(second.status_code, status.HTTP_201_CREATED)
        self.assertNotEqual(first.data['instance']['id'], second.data['instance']['id'])

        delete_response = self.client.delete(
            f'/api/services/{first.data["instance"]["id"]}/',
        )

        self.assertEqual(delete_response.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(Service.objects.filter(pk=first.data['instance']['id']).exists())
        self.assertTrue(Service.objects.filter(pk=second.data['instance']['id']).exists())


class CheckinLocationSettingsTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(username='admin', password='testpass123', is_staff=True)
        self.client.force_authenticate(user=self.user)

    def test_location_settings_default_to_unconfigured_and_50_meters(self):
        response = self.client.get('/api/services/checkin_location/')

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertFalse(response.data['is_configured'])
        self.assertIsNone(response.data['latitude'])
        self.assertEqual(response.data['radius_meters'], 50)

    def test_location_settings_can_be_saved(self):
        response = self.client.put(
            '/api/services/checkin_location/',
            {'latitude': 5.6037, 'longitude': -0.187, 'radius_meters': 50},
            format='json',
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(response.data['is_configured'])
        self.assertEqual(float(response.data['latitude']), 5.6037)
        self.assertEqual(float(response.data['longitude']), -0.187)
        self.assertEqual(response.data['radius_meters'], 50)
        self.assertEqual(CheckinLocation.objects.get(pk=1).radius_meters, 50)

    def test_location_settings_reject_out_of_range_values(self):
        response = self.client.put(
            '/api/services/checkin_location/',
            {'latitude': 91, 'longitude': -0.187, 'radius_meters': 50},
            format='json',
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_location_settings_require_authentication(self):
        self.client.force_authenticate(user=None)
        response = self.client.get('/api/services/checkin_location/')

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)


class AutoMarkEndedServicesTests(TestCase):
    def test_management_command_executes_task_without_celery_dispatch(self):
        summary = {
            'services_processed': 2,
            'total_members_marked': 3,
            'alerts_updated': 3,
            'errors': [],
        }
        output = StringIO()

        with patch(
            'services.management.commands.auto_mark_ended_sessions.'
            'auto_mark_absent_for_ended_services.run',
            return_value=summary,
        ) as run_task:
            call_command('auto_mark_ended_sessions', stdout=output)

        run_task.assert_called_once_with()
        self.assertIn('Processed 2 sessions; marked 3 members absent.', output.getvalue())

    def test_marks_missing_members_for_all_ended_sessions_and_is_idempotent(self):
        now = timezone.make_aware(
            datetime(2026, 11, 29, 12, 0),
            get_current_timezone(),
        )
        checked_in_member = Member.objects.create(full_name='Already Checked In')
        absent_member = Member.objects.create(full_name='Not Checked In')
        visitor = Member.objects.create(full_name='Visitor', is_visitor=True)

        past_service = Service.objects.create(
            name='Past Service',
            date=now.date() - timedelta(days=1),
            start_time='09:00:00',
            end_time='10:00:00',
        )
        ended_service = Service.objects.create(
            name='Ended Today',
            date=now.date(),
            start_time='09:00:00',
            end_time='11:00:00',
        )
        future_service_today = Service.objects.create(
            name='Not Ended Yet',
            date=now.date(),
            start_time='13:00:00',
            end_time='14:00:00',
        )
        future_service = Service.objects.create(
            name='Future Service',
            date=now.date() + timedelta(days=1),
            start_time='09:00:00',
            end_time='10:00:00',
        )
        Attendance.objects.create(
            member=checked_in_member,
            service=ended_service,
            status='present',
        )

        from .tasks import auto_mark_absent_for_ended_services

        with patch('services.tasks.timezone.localtime', return_value=now):
            result = auto_mark_absent_for_ended_services.run()
            repeated_result = auto_mark_absent_for_ended_services.run()

        self.assertEqual(result['services_processed'], 2)
        self.assertEqual(result['total_members_marked'], 3)
        self.assertEqual(result['errors'], [])
        self.assertEqual(repeated_result['total_members_marked'], 0)
        self.assertEqual(
            Attendance.objects.get(member=checked_in_member, service=ended_service).status,
            'present',
        )
        for service in (past_service, ended_service):
            absence = Attendance.objects.get(member=absent_member, service=service)
            self.assertEqual(absence.status, 'absent')
            self.assertEqual(absence.marked_by, 'auto')
            self.assertTrue(absence.is_auto_marked)
        self.assertFalse(Attendance.objects.filter(member=visitor).exists())
        self.assertFalse(
            Attendance.objects.filter(
                service__in=[future_service_today, future_service]
            ).exists()
        )
