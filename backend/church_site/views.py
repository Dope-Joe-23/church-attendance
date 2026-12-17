import logging
from uuid import uuid4
from urllib.parse import urlparse

from django.conf import settings
from cloudinary.exceptions import Error as CloudinaryError
from django.core.files.storage import FileSystemStorage, default_storage
from django.db import transaction
from django.utils import timezone
from cloudinary_storage.storage import VideoMediaCloudinaryStorage
from PIL import Image, UnidentifiedImageError
from rest_framework import serializers, status
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .defaults import default_site_content
from .models import ChurchSiteContent
from .serializers import ChurchSiteContentSerializer, StrictSerializer

logger = logging.getLogger(__name__)

MAX_HERO_VIDEO_SIZE = 50 * 1024 * 1024


class ChurchSiteImageUploadSerializer(StrictSerializer):
    image = serializers.ImageField()

    def validate_image(self, image):
        if image.size > 10 * 1024 * 1024:
            raise serializers.ValidationError('Images must be 10 MB or smaller.')
        return image


class ChurchSiteVideoUploadSerializer(StrictSerializer):
    video = serializers.FileField()

    def validate_video(self, video):
        if video.size > MAX_HERO_VIDEO_SIZE:
            raise serializers.ValidationError('Videos must be 50 MB or smaller.')

        extension = video.name.rsplit('.', 1)[-1].lower() if '.' in video.name else ''
        video.seek(0)
        header = video.read(12)
        video.seek(0)
        is_valid_video = (
            extension == 'mp4' and header[4:8] == b'ftyp'
        ) or (
            extension == 'webm' and header.startswith(b'\x1a\x45\xdf\xa3')
        )
        if not is_valid_video:
            raise serializers.ValidationError('Upload a valid MP4 or WebM video.')
        return video


def normalize_site_content(content):
    normalized = default_site_content()
    normalized.update(content or {})
    defaults = default_site_content()['member_form_config']
    member_form_config = normalized.get('member_form_config') or {}
    normalized['member_form_config'] = {
        **defaults,
        **member_form_config,
        'enabled_fields': member_form_config.get('enabled_fields', defaults['enabled_fields']),
        'required_fields': member_form_config.get('required_fields', defaults['required_fields']),
        'selection_modes': {
            **defaults['selection_modes'],
            **(member_form_config.get('selection_modes') or {}),
        },
        'options': {
            **defaults['options'],
            **(member_form_config.get('options') or {}),
        },
        'custom_fields': member_form_config.get('custom_fields', []),
    }
    normalized['programs'] = [
        {'image_url': '', **program}
        for program in normalized.get('programs', [])
    ]
    normalized['announcements'] = [
        {'image_url': '', **announcement}
        for announcement in normalized.get('announcements', [])
    ]
    return normalized


def get_site_content():
    site, _ = ChurchSiteContent.objects.get_or_create(
        pk=1,
        defaults={
            'draft_content': default_site_content(),
            'published_content': default_site_content(),
        },
    )
    return site


class PublicChurchSiteView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        site = get_site_content()
        return Response({
            'content': normalize_site_content(site.published_content),
            'published_at': site.published_at,
        })


class ChurchSiteEditorView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        site = get_site_content()
        return Response({
            'draft': normalize_site_content(site.draft_content),
            'published': normalize_site_content(site.published_content),
            'published_at': site.published_at,
            'updated_at': site.updated_at,
        })

    def put(self, request):
        serializer = ChurchSiteContentSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        site = get_site_content()
        site.draft_content = serializer.validated_data
        site.save(update_fields=['draft_content', 'updated_at'])
        return Response({
            'draft': normalize_site_content(site.draft_content),
            'published_at': site.published_at,
            'updated_at': site.updated_at,
        })


class ChurchSiteImageUploadView(APIView):
    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser]

    def post(self, request):
        if (
            not settings.DEBUG
            and settings.DEFAULT_FILE_STORAGE == 'django.core.files.storage.FileSystemStorage'
        ):
            return Response(
                {'detail': 'Configure persistent image storage, such as Cloudinary, before uploading website images.'},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        serializer = ChurchSiteImageUploadSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        image_file = serializer.validated_data['image']

        try:
            with Image.open(image_file) as image:
                image_format = image.format
                if image_format not in {'JPEG', 'PNG', 'WEBP'}:
                    raise serializers.ValidationError({
                        'image': 'Upload a JPEG, PNG, or WebP image.'
                    })
                if image.width > 10000 or image.height > 10000 or image.width * image.height > 40000000:
                    raise serializers.ValidationError({
                        'image': 'Image dimensions must be at most 10,000 pixels per side and 40 megapixels total.'
                    })
                image.verify()
        except (UnidentifiedImageError, OSError, Image.DecompressionBombError):
            raise serializers.ValidationError({'image': 'The uploaded file is not a valid image.'})

        extension = {'JPEG': 'jpg', 'PNG': 'png', 'WEBP': 'webp'}[image_format]
        image_file.seek(0)
        storage_path = f'church_site/{uuid4().hex}.{extension}'
        upload_warning = ''
        try:
            storage_name = default_storage.save(storage_path, image_file)
            image_url = default_storage.url(storage_name)
        except CloudinaryError as error:
            logger.warning('Cloudinary rejected a church website image upload: %s', error)
            if not settings.DEBUG:
                return Response(
                    {
                        'detail': (
                            'Cloudinary rejected the upload. Check that the account is active and '
                            'the configured cloud name and API credentials belong to that account.'
                        ),
                    },
                    status=status.HTTP_503_SERVICE_UNAVAILABLE,
                )

            image_file.seek(0)
            local_storage = FileSystemStorage(
                location=settings.MEDIA_ROOT,
                base_url=settings.MEDIA_URL,
            )
            storage_name = local_storage.save(storage_path, image_file)
            image_url = local_storage.url(storage_name)
            upload_warning = (
                'Cloudinary is unavailable; this image is stored locally for development only.'
            )

        if not urlparse(image_url).scheme:
            image_url = request.build_absolute_uri(image_url)

        response_data = {'url': image_url}
        if upload_warning:
            response_data['warning'] = upload_warning
        return Response(response_data, status=status.HTTP_201_CREATED)


class ChurchSiteVideoUploadView(APIView):
    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser]

    def post(self, request):
        if (
            not settings.DEBUG
            and settings.DEFAULT_FILE_STORAGE == 'django.core.files.storage.FileSystemStorage'
        ):
            return Response(
                {'detail': 'Configure persistent media storage, such as Cloudinary, before uploading website videos.'},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        serializer = ChurchSiteVideoUploadSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        video_file = serializer.validated_data['video']
        extension = video_file.name.rsplit('.', 1)[-1].lower()
        storage_path = f'church_site/{uuid4().hex}.{extension}'
        video_storage = (
            VideoMediaCloudinaryStorage()
            if settings.DEFAULT_FILE_STORAGE == 'cloudinary_storage.storage.MediaCloudinaryStorage'
            else default_storage
        )
        upload_warning = ''

        try:
            storage_name = video_storage.save(storage_path, video_file)
            video_url = video_storage.url(storage_name)
        except CloudinaryError as error:
            logger.warning('Cloudinary rejected a church website video upload: %s', error)
            if not settings.DEBUG:
                return Response(
                    {
                        'detail': (
                            'Cloudinary rejected the video upload. Check that the account is active and '
                            'the configured cloud name and API credentials belong to that account.'
                        ),
                    },
                    status=status.HTTP_503_SERVICE_UNAVAILABLE,
                )

            video_file.seek(0)
            local_storage = FileSystemStorage(
                location=settings.MEDIA_ROOT,
                base_url=settings.MEDIA_URL,
            )
            storage_name = local_storage.save(storage_path, video_file)
            video_url = local_storage.url(storage_name)
            upload_warning = (
                'Cloudinary is unavailable; this video is stored locally for development only.'
            )

        if not urlparse(video_url).scheme:
            video_url = request.build_absolute_uri(video_url)

        response_data = {'url': video_url}
        if upload_warning:
            response_data['warning'] = upload_warning
        return Response(response_data, status=status.HTTP_201_CREATED)


class PublishChurchSiteView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        get_site_content()
        with transaction.atomic():
            site = ChurchSiteContent.objects.select_for_update().get(pk=1)
            site.published_content = site.draft_content
            site.published_at = timezone.now()
            site.save(update_fields=['published_content', 'published_at', 'updated_at'])
        return Response({
            'published': site.published_content,
            'published_at': site.published_at,
        }, status=status.HTTP_200_OK)
