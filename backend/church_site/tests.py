from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from django.core.files.uploadedfile import SimpleUploadedFile
from django.contrib.auth.models import User
from django.test import TestCase, override_settings
from PIL import Image
from cloudinary.exceptions import Error as CloudinaryError
from rest_framework.test import APIClient

from .defaults import default_site_content
from .models import ChurchSiteContent


class ChurchSiteContentApiTests(TestCase):
    def setUp(self):
        self.admin = User.objects.create_user(
            username='site-admin',
            password='test-password',
            is_staff=True,
        )
        self.viewer = User.objects.create_user(username='site-viewer', password='test-password')
        ChurchSiteContent.objects.all().delete()

    def client_for(self, user=None):
        client = APIClient()
        if user:
            client.force_authenticate(user=user)
        return client

    @staticmethod
    def png_upload():
        image_bytes = BytesIO()
        Image.new('RGB', (4, 4), color='purple').save(image_bytes, format='PNG')
        return SimpleUploadedFile(
            'hero.png',
            image_bytes.getvalue(),
            content_type='image/png',
        )

    @staticmethod
    def mp4_upload():
        return SimpleUploadedFile(
            'hero.mp4',
            b'\x00\x00\x00\x18ftypisom0000',
            content_type='video/mp4',
        )

    def test_public_page_reads_only_published_content(self):
        client = self.client_for()
        response = client.get('/api/site/public/')

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['content'], default_site_content())

    def test_default_site_content_is_generic(self):
        content = default_site_content()

        self.assertEqual(content['church_name'], 'Your Church')
        self.assertEqual(content['location'], 'Your community')
        self.assertNotIn('WIS', repr(content))

    def test_existing_saved_content_gets_defaults_for_new_sections(self):
        old_content = default_site_content()
        old_content.pop('gallery_items')
        old_content.pop('history_image_url')
        old_content.pop('hero_video_url')
        old_content['programs'] = [{
            'title': 'Sunday service',
            'date': '',
            'time': '',
            'location': '',
            'description': '',
        }]
        ChurchSiteContent.objects.create(
            draft_content=old_content,
            published_content=old_content,
        )

        response = self.client_for(self.admin).get('/api/site/editor/')

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['draft']['gallery_items'], [])
        self.assertEqual(response.data['draft']['programs'][0]['image_url'], '')
        self.assertEqual(response.data['draft']['hero_video_url'], '')

    def test_admin_can_save_draft_without_changing_published_content(self):
        client = self.client_for(self.admin)
        draft = default_site_content()
        draft['hero_title'] = 'A new welcome'
        draft['hero_video_url'] = 'https://media.example.org/worship.mp4'

        response = client.put(
            '/api/site/editor/',
            draft,
            format='json',
        )
        public_response = self.client_for().get('/api/site/public/')

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['draft']['hero_title'], 'A new welcome')
        self.assertEqual(response.data['draft']['hero_video_url'], draft['hero_video_url'])
        self.assertEqual(public_response.data['content'], default_site_content())

    def test_video_url_must_use_http_or_https(self):
        draft = default_site_content()
        draft['hero_video_url'] = 'javascript:alert(1)'

        response = self.client_for(self.admin).put(
            '/api/site/editor/',
            draft,
            format='json',
        )

        self.assertEqual(response.status_code, 400)
        self.assertIn('hero_video_url', response.data)

    def test_member_id_prefix_must_be_alphanumeric(self):
        draft = default_site_content()
        draft['member_form_config']['member_id_prefix'] = 'new-church'

        response = self.client_for(self.admin).put(
            '/api/site/editor/',
            draft,
            format='json',
        )

        self.assertEqual(response.status_code, 400)
        self.assertIn('member_id_prefix', response.data['member_form_config'])

    def test_admin_can_save_and_publish_member_id_prefix(self):
        draft = default_site_content()
        draft['member_form_config']['member_id_prefix'] = 'youth'

        save_response = self.client_for(self.admin).put(
            '/api/site/editor/',
            draft,
            format='json',
        )
        publish_response = self.client_for(self.admin).post(
            '/api/site/editor/publish/',
            {},
            format='json',
        )
        public_response = self.client_for().get('/api/site/public/')

        self.assertEqual(save_response.status_code, 200)
        self.assertEqual(publish_response.status_code, 200)
        self.assertEqual(
            public_response.data['content']['member_form_config']['member_id_prefix'],
            'YOUTH',
        )

    def test_admin_can_publish_saved_draft(self):
        client = self.client_for(self.admin)
        draft = default_site_content()
        draft['hero_title'] = 'Published welcome'
        client.put(
            '/api/site/editor/',
            draft,
            format='json',
        )

        response = client.post(
            '/api/site/editor/publish/',
            {},
            format='json',
        )
        public_response = self.client_for().get('/api/site/public/')

        self.assertEqual(response.status_code, 200)
        self.assertEqual(public_response.data['content']['hero_title'], 'Published welcome')

    def test_staff_user_cannot_edit_or_publish_website(self):
        client = self.client_for(self.viewer)
        draft = default_site_content()
        original_title = draft['hero_title']
        draft['hero_title'] = 'Unauthorized update'

        editor_response = client.get('/api/site/editor/')
        save_response = client.put(
            '/api/site/editor/',
            draft,
            format='json',
        )
        publish_response = client.post(
            '/api/site/editor/publish/',
            {},
            format='json',
        )
        public_response = self.client_for().get('/api/site/public/')

        self.assertEqual(editor_response.status_code, 403)
        self.assertEqual(save_response.status_code, 403)
        self.assertEqual(publish_response.status_code, 403)
        self.assertEqual(public_response.data['content']['hero_title'], original_title)

    def test_anonymous_users_cannot_edit_or_publish_website(self):
        client = self.client_for()
        draft = default_site_content()

        responses = [
            client.get('/api/site/editor/'),
            client.put('/api/site/editor/', draft, format='json'),
            client.post(
                '/api/site/editor/upload-video/',
                {'video': self.mp4_upload()},
                format='multipart',
            ),
            client.post('/api/site/editor/publish/', {}, format='json'),
        ]

        for response in responses:
            self.assertEqual(response.status_code, 401)

    def test_admin_can_upload_a_website_image(self):
        with TemporaryDirectory() as media_root:
            with override_settings(
                DEBUG=True,
                DEFAULT_FILE_STORAGE='django.core.files.storage.FileSystemStorage',
                MEDIA_ROOT=media_root,
                STORAGES={
                    'default': {'BACKEND': 'django.core.files.storage.FileSystemStorage'},
                    'staticfiles': {
                        'BACKEND': 'whitenoise.storage.CompressedManifestStaticFilesStorage',
                    },
                },
            ):
                response = self.client_for(self.admin).post(
                    '/api/site/editor/upload-image/',
                    {'image': self.png_upload()},
                    format='multipart',
                )

        self.assertEqual(response.status_code, 201)
        self.assertIn('/media/church_site/', response.data['url'])

    def test_admin_can_upload_a_hero_video(self):
        with TemporaryDirectory() as media_root:
            with override_settings(
                DEBUG=True,
                DEFAULT_FILE_STORAGE='django.core.files.storage.FileSystemStorage',
                MEDIA_ROOT=media_root,
                STORAGES={
                    'default': {'BACKEND': 'django.core.files.storage.FileSystemStorage'},
                    'staticfiles': {
                        'BACKEND': 'whitenoise.storage.CompressedManifestStaticFilesStorage',
                    },
                },
            ):
                response = self.client_for(self.admin).post(
                    '/api/site/editor/upload-video/',
                    {'video': self.mp4_upload()},
                    format='multipart',
                )
                saved_mp4_paths = list(Path(media_root).rglob('*.mp4'))

        self.assertEqual(response.status_code, 201)
        self.assertIn('/media/church_site/', response.data['url'])
        self.assertEqual(len(saved_mp4_paths), 1)

    def test_invalid_hero_video_upload_is_rejected(self):
        response = self.client_for(self.admin).post(
            '/api/site/editor/upload-video/',
            {'video': SimpleUploadedFile(
                'hero.mp4',
                b'not a video',
                content_type='video/mp4',
            )},
            format='multipart',
        )

        self.assertEqual(response.status_code, 400)
        self.assertIn('video', response.data)

    def test_cloudinary_failure_falls_back_to_local_media_in_debug(self):
        with TemporaryDirectory() as media_root:
            with override_settings(
                DEBUG=True,
                MEDIA_ROOT=media_root,
                MEDIA_URL='/media/',
                STORAGES={
                    'default': {'BACKEND': 'django.core.files.storage.FileSystemStorage'},
                    'staticfiles': {
                        'BACKEND': 'whitenoise.storage.CompressedManifestStaticFilesStorage',
                    },
                },
            ):
                with patch(
                    'church_site.views.default_storage.save',
                    side_effect=CloudinaryError('cloud_name is disabled'),
                ):
                    response = self.client_for(self.admin).post(
                        '/api/site/editor/upload-image/',
                        {'image': self.png_upload()},
                        format='multipart',
                    )

                self.assertEqual(response.status_code, 201)
                self.assertIn('stored locally for development only', response.data['warning'])
                self.assertEqual(len(list(Path(media_root).rglob('*.png'))), 1)

    def test_cloudinary_failure_returns_actionable_error_in_production(self):
        with override_settings(
            DEBUG=False,
            DEFAULT_FILE_STORAGE='cloudinary_storage.storage.MediaCloudinaryStorage',
        ):
            with patch(
                'church_site.views.default_storage.save',
                side_effect=CloudinaryError('cloud_name is disabled'),
            ):
                response = self.client_for(self.admin).post(
                    '/api/site/editor/upload-image/',
                    {'image': self.png_upload()},
                    format='multipart',
                )

        self.assertEqual(response.status_code, 503)
        self.assertIn('Check that the account is active', response.data['detail'])

    def test_non_image_upload_is_rejected(self):
        response = self.client_for(self.admin).post(
            '/api/site/editor/upload-image/',
            {'image': SimpleUploadedFile('notes.txt', b'not an image', content_type='text/plain')},
            format='multipart',
        )

        self.assertEqual(response.status_code, 400)
        self.assertIn('image', response.data)

    def test_website_images_can_be_attached_to_events_and_gallery_items(self):
        draft = default_site_content()
        draft['programs'] = [{
            'title': 'Community day',
            'date': '',
            'time': '',
            'location': '',
            'description': '',
            'image_url': 'https://example.com/event.jpg',
        }]
        draft['gallery_items'] = [{
            'image_url': 'https://example.com/gallery.jpg',
            'caption': 'Our church family',
        }]

        response = self.client_for(self.admin).put(
            '/api/site/editor/',
            draft,
            format='json',
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['draft']['programs'][0]['image_url'], 'https://example.com/event.jpg')
        self.assertEqual(response.data['draft']['gallery_items'][0]['caption'], 'Our church family')

    def test_invalid_theme_color_is_rejected(self):
        draft = default_site_content()
        draft['primary_color'] = 'purple'

        response = self.client_for(self.admin).put(
            '/api/site/editor/',
            draft,
            format='json',
        )

        self.assertEqual(response.status_code, 400)
        self.assertIn('primary_color', response.data)
