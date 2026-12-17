from rest_framework import viewsets, status
from rest_framework.decorators import action
from rest_framework.permissions import IsAuthenticated, IsAdminUser, AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView
from django.conf import settings
from .models import (
    CareMessageConfiguration,
    ContactLog,
    InvitationCode,
    Member,
    MemberAbsenteeismAlert,
    MemberAbsenteeismMetric,
    MemberAlert,
    MemberSelfCheckinLink,
)
from .serializers import (
    MemberSerializer, MemberListSerializer, MemberDetailSerializer, MemberAlertSerializer, 
    ContactLogSerializer, MemberAbsenteeismAlertSerializer, MemberAbsenteeismMetricSerializer,
    CareMessageConfigurationSerializer, InvitationCodeSerializer
)
from .email_service import send_qr_code_email
from django.utils import timezone
import logging
import re
from urllib.parse import quote

logger = logging.getLogger(__name__)

CHRONIC_ABSENCE_THRESHOLD = 10


def _latest_completed_session_ids(threshold=CHRONIC_ABSENCE_THRESHOLD):
    from django.db.models import Q
    from services.models import Service

    now = timezone.localtime()
    return list(
        Service.objects.filter(date__isnull=False)
        .filter(
            Q(date__lt=now.date())
            | Q(date=now.date(), end_time__lte=now.time())
        )
        .order_by('-date', '-end_time', '-id')
        .values_list('id', flat=True)[:threshold]
    )


def _format_whatsapp_link_number(phone_number):
    raw_number = phone_number.strip()
    digits = re.sub(r'\D', '', raw_number)
    if raw_number.startswith('+'):
        international_number = digits
    elif raw_number.startswith('00'):
        international_number = digits[2:]
    elif digits.startswith('233'):
        international_number = digits
    elif digits.startswith('0'):
        international_number = f'233{digits[1:]}'
    else:
        international_number = f'233{digits}'

    if not 8 <= len(international_number) <= 15:
        raise ValueError('Member phone number is not a valid international number.')
    return international_number


class InvitationCodeViewSet(viewsets.ModelViewSet):
    """
    ViewSet for managing invitation codes
    
    Endpoints:
    - GET /invitations/ - List all invitation codes (admin only)
    - POST /invitations/ - Create new invitation code (admin only)
    - GET /invitations/{id}/ - Get invitation code details (admin only)
    - DELETE /invitations/{id}/ - Delete invitation code (admin only)
    - POST /invitations/validate/ - Validate an invitation code
    """
    
    queryset = InvitationCode.objects.all()
    serializer_class = InvitationCodeSerializer
    permission_classes = [IsAdminUser]
    
    def get_queryset(self):
        """Only authenticated users can see invitation codes, ordered by creation date"""
        return InvitationCode.objects.all().order_by('-created_at')
    
    def create(self, request, *args, **kwargs):
        """
        Create a new invitation code.
        
        Required fields:
        - expires_at: ISO format datetime (e.g., "2024-12-31T23:59:59Z")
        
        Optional fields:
        - email: Restrict code to specific email
        """
        data = request.data.copy()
        data['created_by'] = request.user.id
        
        serializer = self.get_serializer(data=data)
        serializer.is_valid(raise_exception=True)
        self.perform_create(serializer)
        
        return Response(serializer.data, status=status.HTTP_201_CREATED)
    
    def perform_create(self, serializer):
        """Set the created_by field to the current user"""
        serializer.save(created_by=self.request.user)
    
    @action(detail=False, methods=['post'])
    def generate_bulk(self, request):
        """
        Generate multiple invitation codes at once.
        
        Request body:
        {
            "count": 5,
            "emails": ["user1@example.com", "user2@example.com"],  // optional
            "expires_at": "2024-12-31T23:59:59Z"
        }
        """
        count = request.data.get('count', 1)
        emails = request.data.get('emails', [])
        expires_at_str = request.data.get('expires_at')
        role = request.data.get('role', InvitationCode.Role.STAFF)
        
        if not expires_at_str:
            return Response(
                {'error': 'expires_at is required'},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        if count < 1 or count > 100:
            return Response(
                {'error': 'count must be between 1 and 100'},
                status=status.HTTP_400_BAD_REQUEST
            )

        if role not in InvitationCode.Role.values:
            return Response(
                {'error': 'role must be staff or admin'},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        # Parse expiry time
        try:
            from django.utils.dateparse import parse_datetime
            expires_at = parse_datetime(expires_at_str)
            if not expires_at:
                raise ValueError("Invalid datetime format")
        except (ValueError, TypeError):
            return Response(
                {'error': 'Invalid expires_at format. Use ISO format (e.g., 2024-12-31T23:59:59Z)'},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        # Generate codes
        codes = []
        for i in range(count):
            email = emails[i] if i < len(emails) else None
            invitation = InvitationCode.objects.create(
                code=InvitationCode.generate_code(),
                email=email,
                role=role,
                created_by=request.user,
                expires_at=expires_at
            )
            codes.append(invitation)
        
        serializer = self.get_serializer(codes, many=True)
        return Response({
            'count': len(codes),
            'codes': serializer.data
        }, status=status.HTTP_201_CREATED)
    
    @action(detail=False, methods=['post'], permission_classes=[AllowAny])
    def validate(self, request):
        """
        Validate an invitation code without using it.
        
        Request body:
        {
            "code": "invitation-code-here",
            "email": "user@example.com"  // optional
        }
        
        Returns validation result.
        """
        code = request.data.get('code', '').strip()
        email = request.data.get('email', '').strip().lower()
        
        if not code:
            return Response(
                {'error': 'code is required'},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        try:
            invitation = InvitationCode.objects.get(code=code)
        except InvitationCode.DoesNotExist:
            return Response({
                'valid': False,
                'error': 'Invalid invitation code'
            }, status=status.HTTP_200_OK)
        
        # Check if valid
        if not invitation.is_valid():
            return Response({
                'valid': False,
                'error': 'Invitation code has expired or already been used'
            }, status=status.HTTP_200_OK)
        
        # Check email if provided
        if invitation.email and email and invitation.email.lower() != email:
            return Response({
                'valid': False,
                'error': f'This invitation code is only valid for {invitation.email}'
            }, status=status.HTTP_200_OK)
        
        return Response({
            'valid': True,
            'email': invitation.email,
            'expires_at': invitation.expires_at
        }, status=status.HTTP_200_OK)
    
    @action(detail=False, methods=['get'])
    def active(self, request):
        """Get all active (unused and not expired) invitation codes"""
        active_codes = [code for code in InvitationCode.objects.filter(used=False) if code.is_valid()]
        serializer = self.get_serializer(active_codes, many=True)
        return Response(serializer.data)
    
    @action(detail=False, methods=['get'])
    def used(self, request):
        """Get all used invitation codes"""
        used_codes = InvitationCode.objects.filter(used=True)
        serializer = self.get_serializer(used_codes, many=True)
        return Response(serializer.data)


class MemberViewSet(viewsets.ModelViewSet):
    """
    ViewSet for Member management
    
    Endpoints:
    - GET /members/ - List all members
    - POST /members/ - Create new member
    - GET /members/{id}/ - Get member details
    - PUT /members/{id}/ - Update member
    - DELETE /members/{id}/ - Delete member
    - GET /members/{id}/qr_code/ - Get member QR code
    - POST /members/{id}/send_qr_email/ - Send QR code via email
    """
    
    queryset = Member.objects.all()
    serializer_class = MemberListSerializer

    def get_permissions(self):
        if self.action in {'with_ten_absences', 'care_message_config', 'prepare_care_whatsapp'}:
            return [IsAdminUser()]
        return [IsAuthenticated()]
    
    def get_serializer_class(self):
        if self.action == 'retrieve':
            return MemberDetailSerializer
        return MemberListSerializer

    @action(
        detail=True,
        methods=['get', 'post', 'delete'],
        url_path='self_checkin_link',
        permission_classes=[IsAuthenticated],
    )
    def self_checkin_link(self, request, pk=None):
        member = self.get_object()
        link = MemberSelfCheckinLink.objects.filter(
            member=member,
            revoked_at__isnull=True,
        ).first()

        if request.method == 'GET':
            response = Response({
                'active': link is not None,
                'updated_at': link.updated_at if link else None,
            })
            response['Cache-Control'] = 'no-store'
            return response

        if request.method == 'DELETE':
            if link:
                link.revoked_at = timezone.now()
                link.save(update_fields=['revoked_at', 'updated_at'])
            response = Response({'active': False})
            response['Cache-Control'] = 'no-store'
            return response

        if member.is_visitor:
            return Response(
                {'error': 'Visitors cannot have self check-in links.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        link, token, replaced = MemberSelfCheckinLink.issue_for_member(member)
        response = Response(
            {
                'url': f'{settings.FRONTEND_URL.rstrip("/")}/checkin/member/{token}',
                'replaced': replaced,
                'updated_at': link.updated_at,
            },
            status=status.HTTP_200_OK if replaced else status.HTTP_201_CREATED,
        )
        response['Cache-Control'] = 'no-store'
        return response
    
    def create(self, request, *args, **kwargs):
        """
        Create a new member
        
        Required fields: full_name
        Optional fields: member_id, email, phone, department, group, etc.
        
        Auto-generated: member_id (if not provided), qr_code_image, qr_code_data
        """
        try:
            serializer = self.get_serializer(data=request.data)
            serializer.is_valid(raise_exception=True)
            self.perform_create(serializer)
            headers = self.get_success_headers(serializer.data)
            return Response(serializer.data, status=status.HTTP_201_CREATED, headers=headers)
        except Exception as e:
            logger.error(f"Error creating member: {str(e)}", exc_info=True)
            # Return serializer errors if validation failed, otherwise return generic error
            if hasattr(e, 'detail'):
                return Response(
                    {'error': str(e.detail)},
                    status=status.HTTP_400_BAD_REQUEST
                )
            return Response(
                {'error': f'Failed to create member: {str(e)}'},
                status=status.HTTP_400_BAD_REQUEST
            )
    
    @action(detail=False, methods=['get'])
    def by_member_id(self, request):
        """
        Get member by member_id
        Usage: /members/by_member_id/?member_id=ABC123
        """
        member_id = request.query_params.get('member_id')
        if not member_id:
            return Response(
                {'error': 'member_id query parameter is required'},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        try:
            member = Member.objects.get(member_id=member_id)
            serializer = MemberDetailSerializer(member)
            return Response(serializer.data)
        except Member.DoesNotExist:
            return Response(
                {'error': f'Member with ID {member_id} not found'},
                status=status.HTTP_404_NOT_FOUND
            )
    
    @action(detail=True, methods=['get'])
    def qr_code(self, request, pk=None):
        """Get QR code for a member; returns base64 data as a data URI."""
        member = self.get_object()
        if member.qr_code_data:
            return Response({
                'qr_code_image': f"data:image/png;base64,{member.qr_code_data}",
                'qr_code_base64': member.qr_code_data,
                'member_id': member.member_id
            })
        elif member.qr_code_image:
            # Fallback to file URL if base64 data not available
            return Response({
                'qr_code_image': member.qr_code_image.url,
                'member_id': member.member_id
            })
        return Response(
            {'error': 'QR code not available'},
            status=status.HTTP_404_NOT_FOUND
        )

    @action(detail=True, methods=['get'])
    def membership_card(self, request, pk=None):
        """Generate and return a styled membership card PNG with member details and QR code."""
        from .qr_card_generator import generate_qr_code_card, get_card_as_base64
        from django.http import HttpResponse
        member = self.get_object()
        try:
            card_png = generate_qr_code_card(member, format='png')
            return HttpResponse(card_png, content_type='image/png',
                                headers={
                                    'Content-Disposition': f'attachment; filename="membership_card_{member.member_id}.png"'
                                })
        except Exception as e:
            logger.error(f"Error generating membership card: {str(e)}")
            return Response(
                {'error': f'Failed to generate card: {str(e)}'},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )

    @action(detail=True, methods=['get'])
    def membership_card_data(self, request, pk=None):
        """Return styled membership card as base64 data URI for embedding."""
        from .qr_card_generator import get_card_as_data_uri
        member = self.get_object()
        try:
            card_data_uri = get_card_as_data_uri(member, format='png')
            return Response({
                'card_data_uri': card_data_uri,
                'member_id': member.member_id,
                'member_name': member.full_name
            })
        except Exception as e:
            logger.error(f"Error generating membership card data: {str(e)}")
            return Response(
                {'error': f'Failed to generate card: {str(e)}'},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )

    @action(detail=True, methods=['post'])
    def send_qr_email(self, request, pk=None):
        """Send QR code email to member"""
        member = self.get_object()
        
        if not member.email:
            return Response({
                'success': False,
                'message': f'Member {member.full_name} does not have an email address'
            }, status=status.HTTP_400_BAD_REQUEST)
        
        try:
            success = send_qr_code_email(member)
            if success:
                return Response({
                    'success': True,
                    'message': f'QR code email sent to {member.email}'
                })
            else:
                return Response({
                    'success': False,
                    'message': 'Failed to send email. Check your email settings.'
                }, status=status.HTTP_500_INTERNAL_SERVER_ERROR)
        except Exception as e:
            return Response({
                'success': False,
                'message': f'Error sending email: {str(e)}'
            }, status=status.HTTP_500_INTERNAL_SERVER_ERROR)
    
    @action(detail=True, methods=['post'])
    def send_qr_whatsapp(self, request, pk=None):
        """
        Send QR code via WhatsApp to member
        
        Optional request fields:
        - phone_number: Override member's phone number
        """
        member = self.get_object()
        
        try:
            from .whatsapp_service import WhatsAppService
            
            service = WhatsAppService()
            
            if not service.is_enabled():
                return Response({
                    'success': False,
                    'message': (
                        'WhatsApp service not configured. Set TWILIO_ACCOUNT_SID, '
                        'TWILIO_AUTH_TOKEN, and TWILIO_WHATSAPP_FROM in the environment.'
                    )
                }, status=status.HTTP_400_BAD_REQUEST)
            
            # Get phone number from request or member
            phone_number = request.data.get('phone_number') or member.phone
            
            if not phone_number:
                return Response({
                    'success': False,
                    'message': f'Member {member.full_name} does not have a phone number'
                }, status=status.HTTP_400_BAD_REQUEST)
            
            # Send message
            result = service.send_qr_code(member, phone_number)
            
            return Response(result, status=status.HTTP_200_OK if result['success'] else status.HTTP_500_INTERNAL_SERVER_ERROR)
            
        except Exception as e:
            return Response({
                'success': False,
                'message': f'Error sending WhatsApp message: {str(e)}'
            }, status=status.HTTP_500_INTERNAL_SERVER_ERROR)
    
    @action(detail=False, methods=['post'])
    def send_qr_whatsapp_bulk(self, request):
        """
        Send QR codes via WhatsApp to multiple members
        
        Request body:
        {
            "member_ids": [1, 2, 3],  // or
            "filter": "all"  // or "recent", "with_phone"
        }
        """
        try:
            from .whatsapp_service import WhatsAppService
            
            service = WhatsAppService()
            
            if not service.is_enabled():
                return Response({
                    'success': False,
                    'message': 'WhatsApp service not configured.'
                }, status=status.HTTP_400_BAD_REQUEST)
            
            # Get members
            member_ids = request.data.get('member_ids')
            filter_type = request.data.get('filter', 'with_phone')
            
            if member_ids:
                members = Member.objects.filter(id__in=member_ids, is_visitor=False)
            elif filter_type == 'all':
                members = Member.objects.filter(is_visitor=False)
            elif filter_type == 'with_phone':
                members = Member.objects.filter(is_visitor=False, phone__isnull=False).exclude(phone='')
            elif filter_type == 'recent':
                from django.utils import timezone
                from datetime import timedelta
                recent_date = timezone.now() - timedelta(days=30)
                members = Member.objects.filter(
                    is_visitor=False,
                    phone__isnull=False,
                    created_at__gte=recent_date
                ).exclude(phone='')
            else:
                return Response({
                    'success': False,
                    'message': f'Unknown filter: {filter_type}'
                }, status=status.HTTP_400_BAD_REQUEST)
            
            # Send messages
            results = service.send_qr_code_bulk(list(members))
            
            return Response({
                'success': True,
                **results
            }, status=status.HTTP_200_OK)
            
        except Exception as e:
            return Response({
                'success': False,
                'message': f'Error sending bulk WhatsApp messages: {str(e)}'
            }, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

    @action(detail=False, methods=['get'])
    def with_ten_absences(self, request):
        """
        Return members with an explicit absence record for each of the 10 most
        recent completed sessions. Fewer than 10 completed sessions yields an empty list.
        """
        threshold = CHRONIC_ABSENCE_THRESHOLD
        try:
            from attendance.models import Attendance
            from django.db.models import Count
            last_sessions = _latest_completed_session_ids(threshold)

            if len(last_sessions) < threshold:
                return Response(
                    {'count': 0, 'members': [], 'threshold': threshold},
                    status=status.HTTP_200_OK,
                )

            # Count distinct absent services per member among these sessions
            member_absent_counts = Attendance.objects.filter(
                service_id__in=last_sessions,
                status='absent'
            ).values('member_id').annotate(
                absent_services=Count('service_id', distinct=True)
            ).filter(absent_services=threshold)

            member_ids = [m['member_id'] for m in member_absent_counts]

            members_qs = Member.objects.filter(id__in=member_ids)
            members_list = [
                {
                    'id': m.id,
                    'member_id': m.member_id,
                    'full_name': m.full_name,
                    'email': m.email,
                    'phone': m.phone,
                }
                for m in members_qs
            ]

            return Response(
                {
                    'count': len(member_ids),
                    'members': members_list,
                    'threshold': threshold,
                },
                status=status.HTTP_200_OK,
            )

        except Exception as e:
            logger.error(f"Error in with_ten_absences: {str(e)}", exc_info=True)
            return Response(
                {
                    'count': 0,
                    'members': [],
                    'threshold': threshold,
                    'error': str(e),
                },
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

    @action(detail=False, methods=['get', 'put'], url_path='care_message_config')
    def care_message_config(self, request):
        configuration = CareMessageConfiguration.get_active()
        if request.method == 'GET':
            return Response(CareMessageConfigurationSerializer(configuration).data)

        serializer = CareMessageConfigurationSerializer(
            configuration,
            data=request.data,
        )
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)

    @action(detail=True, methods=['post'], url_path='prepare_care_whatsapp')
    def prepare_care_whatsapp(self, request, pk=None):
        member = self.get_object()
        if not member.phone:
            return Response(
                {'error': 'This member does not have a phone number.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            recipient_number = _format_whatsapp_link_number(member.phone)
        except ValueError as error:
            return Response(
                {'error': str(error)},
                status=status.HTTP_400_BAD_REQUEST,
            )

        from attendance.models import Attendance

        threshold = CHRONIC_ABSENCE_THRESHOLD
        session_ids = _latest_completed_session_ids(threshold)
        if len(session_ids) < threshold:
            return Response(
                {'error': 'There are not enough completed sessions to verify chronic absence.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        absent_sessions = Attendance.objects.filter(
            member=member,
            service_id__in=session_ids,
            status='absent',
        ).values('service_id').distinct().count()
        if absent_sessions != threshold:
            return Response(
                {'error': 'This member is no longer on the chronic absentee list.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        configuration = CareMessageConfiguration.get_active()
        from django.conf import settings

        name_parts = member.full_name.split()
        message = configuration.message_template.format_map({
            'first_name': name_parts[0] if name_parts else member.full_name,
            'full_name': member.full_name,
            'member_id': member.member_id,
            'church_name': getattr(settings, 'CHURCH_NAME', 'Our Church'),
            'absence_count': str(absent_sessions),
            'threshold': str(threshold),
        })

        encoded_message = quote(message, safe='')
        return Response({
            'whatsapp_url': (
                f'https://wa.me/{recipient_number}?text={encoded_message}'
            ),
            'whatsapp_web_url': (
                'https://web.whatsapp.com/send'
                f'?phone={recipient_number}&text={encoded_message}'
            ),
        })


class MemberAlertViewSet(viewsets.ModelViewSet):
    """
    ViewSet for Member Alerts
    
    Endpoints:
    - GET /alerts/ - List all alerts
    - POST /alerts/ - Create new alert
    - GET /alerts/{id}/ - Get alert details
    - PUT /alerts/{id}/ - Update alert
    """
    
    queryset = MemberAlert.objects.all()
    serializer_class = MemberAlertSerializer
    permission_classes = [IsAdminUser]
    
    @action(detail=False, methods=['get'])
    def unresolved(self, request):
        """Get all unresolved alerts. Optionally recalculates with ?recalculate=true"""
        try:
            # Only recalculate if explicitly requested (to avoid timeouts on every request)
            if request.query_params.get('recalculate') == 'true':
                from members.utils import recalculate_member_alerts
                recalculate_member_alerts()
        except Exception as e:
            import logging
            logger = logging.getLogger(__name__)
            logger.error(f"Error recalculating alerts: {str(e)}")
        
        alerts = MemberAlert.objects.filter(is_resolved=False).order_by('-created_at')
        serializer = self.get_serializer(alerts, many=True)
        return Response(serializer.data)
    
    @action(detail=False, methods=['get'])
    def by_level(self, request):
        """Get alerts by level. Usage: /alerts/by_level/?level=critical"""
        level = request.query_params.get('level')
        if not level:
            return Response(
                {'error': 'level query parameter is required'},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        alerts = MemberAlert.objects.filter(alert_level=level, is_resolved=False).order_by('-created_at')
        serializer = self.get_serializer(alerts, many=True)
        return Response(serializer.data)
    
    @action(detail=False, methods=['post'])
    def recalculate(self, request):
        """
        Recalculate all alerts based on actual attendance data.
        This rebuilds alerts for members with absences from sessions.
        Useful if alerts are out of sync with attendance data.
        """
        from members.utils import recalculate_member_alerts
        
        try:
            summary = recalculate_member_alerts()
            return Response({
                'success': True,
                'message': 'Alerts recalculated successfully',
                'summary': summary
            }, status=status.HTTP_200_OK)
        except Exception as e:
            return Response({
                'error': f'Failed to recalculate alerts: {str(e)}'
            }, status=status.HTTP_500_INTERNAL_SERVER_ERROR)
    
    @action(detail=False, methods=['get'])
    def diagnostic(self, request):
        """
        Get diagnostic information about alerts and member absences.
        Helps debug why alerts may not be showing.
        """
        from attendance.models import Attendance
        from services.models import Service
        from datetime import timedelta

        three_months_ago = timezone.now().date() - timedelta(days=90)
        
        # Count total attendance records
        total_attendance = Attendance.objects.count()
        recent_attendance = Attendance.objects.filter(
            service__date__gte=three_months_ago
        ).count()
        
        # Count by status
        present_count = Attendance.objects.filter(status='present').count()
        absent_count = Attendance.objects.filter(status='absent').count()
        
        # Count by member
        members_with_attendance = set(
            Attendance.objects.values_list('member_id', flat=True).distinct()
        )
        
        # Count members with absences
        members_with_absences = set(
            Attendance.objects.filter(status='absent').values_list('member_id', flat=True).distinct()
        )
        
        # Get members and their absence counts
        members_data = []
        for member in Member.objects.filter(is_visitor=False):
            member_absences = Attendance.objects.filter(
                member=member,
                status='absent',
                service__date__gte=three_months_ago
            ).count()
            
            if member_absences > 0:
                members_data.append({
                    'member_id': member.id,
                    'name': member.full_name,
                    'absences_last_90_days': member_absences,
                    'database_consecutive_absences': member.consecutive_absences,
                    'attendance_status': member.attendance_status,
                    'has_unresolved_alert': MemberAlert.objects.filter(
                        member=member,
                        is_resolved=False
                    ).exists()
                })
        
        # Count alerts
        total_alerts = MemberAlert.objects.count()
        unresolved_alerts = MemberAlert.objects.filter(is_resolved=False).count()
        early_warning_alerts = MemberAlert.objects.filter(
            alert_level='early_warning',
            is_resolved=False
        ).count()
        at_risk_alerts = MemberAlert.objects.filter(
            alert_level='at_risk',
            is_resolved=False
        ).count()
        critical_alerts = MemberAlert.objects.filter(
            alert_level='critical',
            is_resolved=False
        ).count()
        
        return Response({
            'attendance_summary': {
                'total_attendance_records': total_attendance,
                'recent_attendance_records (last 90 days)': recent_attendance,
                'present_count': present_count,
                'absent_count': absent_count,
                'unique_members_with_attendance': len(members_with_attendance),
                'unique_members_with_absences': len(members_with_absences)
            },
            'alert_summary': {
                'total_alerts': total_alerts,
                'unresolved_alerts': unresolved_alerts,
                'early_warning_unresolved': early_warning_alerts,
                'at_risk_unresolved': at_risk_alerts,
                'critical_unresolved': critical_alerts
            },
            'members_with_absences': members_data,
            'notes': [
                'If members have absences but no alerts, run POST /members/alerts/recalculate/',
                'Check that member consecutive_absences matches actual absence count',
                'Early Warning alert needs 2+ absences, At Risk needs 4+ absences, Critical needs 8+ absences'
            ]
        })
    
    
    @action(detail=True, methods=['post'])
    def resolve(self, request, pk=None):
        """Resolve an alert"""
        alert = self.get_object()
        alert.is_resolved = True
        alert.resolved_at = timezone.now()
        alert.resolution_notes = request.data.get('resolution_notes', '')
        alert.save()
        serializer = self.get_serializer(alert)
        return Response(serializer.data)


class ContactLogViewSet(viewsets.ModelViewSet):
    """
    ViewSet for Contact Logs
    
    Endpoints:
    - GET /contact-logs/ - List all contact logs
    - POST /contact-logs/ - Create new contact log
    - GET /contact-logs/{id}/ - Get contact log details
    """
    
    queryset = ContactLog.objects.all()
    serializer_class = ContactLogSerializer
    permission_classes = [IsAuthenticated]
    
    @action(detail=False, methods=['get'])
    def by_member(self, request):
        """Get contact logs for a specific member. Usage: /contact-logs/by_member/?member_id=1"""
        member_id = request.query_params.get('member_id')
        if not member_id:
            return Response(
                {'error': 'member_id query parameter is required'},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        logs = ContactLog.objects.filter(member_id=member_id).order_by('-contact_date')
        serializer = self.get_serializer(logs, many=True)
        return Response(serializer.data)
    
    @action(detail=False, methods=['get'])
    def pending_followup(self, request):
        """Get contact logs with pending follow-ups"""
        logs = ContactLog.objects.filter(follow_up_needed=True, follow_up_date__isnull=False).order_by('follow_up_date')
        serializer = self.get_serializer(logs, many=True)
        return Response(serializer.data)


class MemberAbsenteeismAlertViewSet(viewsets.ModelViewSet):
    """
    ViewSet for Member Absenteeism Alerts (NEW SYSTEM)
    
    Ratio-based alerts triggered by absenteeism metrics.
    Thresholds:
    - early_warning: 25-39% absent
    - at_risk: 40-59% absent
    - critical: 60%+ absent
    
    Endpoints:
    - GET /absenteeism-alerts/ - List all alerts
    - GET /absenteeism-alerts/unresolved/ - List unresolved alerts
    - GET /absenteeism-alerts/by-level/ - Filter by level
    - POST /absenteeism-alerts/{id}/resolve/ - Resolve an alert
    """
    
    queryset = MemberAbsenteeismAlert.objects.all()
    serializer_class = MemberAbsenteeismAlertSerializer
    permission_classes = [IsAdminUser]
    
    @action(detail=False, methods=['get'])
    def unresolved(self, request):
        """Get all unresolved absenteeism alerts with proper pagination"""
        from members.utils import recalculate_all_absenteeism_metrics
        
        # Optionally recalculate metrics if requested
        if request.query_params.get('recalculate') == 'true':
            try:
                recalculate_all_absenteeism_metrics()
            except Exception as e:
                import logging
                logger = logging.getLogger(__name__)
                logger.error(f"Error recalculating absenteeism metrics: {str(e)}")
        
        # Get all unresolved alerts with proper pagination
        alerts = MemberAbsenteeismAlert.objects.filter(is_resolved=False).select_related('member').order_by('-created_at')
        
        # Apply pagination
        page = self.paginate_queryset(alerts, request)
        if page is not None:
            serializer = self.get_serializer(page, many=True)
            return self.get_paginated_response(serializer.data)
        
        serializer = self.get_serializer(alerts, many=True)
        return Response(serializer.data)
    
    @action(detail=False, methods=['get'])
    def by_level(self, request):
        """Get alerts by level. Usage: /absenteeism-alerts/by_level/?level=critical"""
        level = request.query_params.get('level')
        if not level:
            return Response(
                {'error': 'level query parameter is required'},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        alerts = MemberAbsenteeismAlert.objects.filter(alert_level=level, is_resolved=False).order_by('-created_at')
        serializer = self.get_serializer(alerts, many=True)
        return Response(serializer.data)
    
    @action(detail=True, methods=['post'])
    def resolve(self, request, pk=None):
        """Resolve an alert"""
        alert = self.get_object()
        alert.is_resolved = True
        alert.resolved_at = timezone.now()
        alert.resolution_notes = request.data.get('resolution_notes', 'Resolved through pastoral care')
        alert.save()
        serializer = self.get_serializer(alert)
        return Response(serializer.data)


class MemberAbsenteeismMetricViewSet(viewsets.ReadOnlyModelViewSet):
    """
    ViewSet for Member Absenteeism Metrics (READ-ONLY)
    
    Metrics are calculated from last 10 services with recurring services weighted 1.5x.
    
    Endpoints:
    - GET /absenteeism-metrics/ - List all metrics
    - GET /absenteeism-metrics/{id}/ - Get metric details
    - GET /absenteeism-metrics/by_member/ - Get metric for a specific member
    """
    
    queryset = MemberAbsenteeismMetric.objects.all()
    serializer_class = MemberAbsenteeismMetricSerializer
    permission_classes = [IsAdminUser]
    
    def list(self, request, *args, **kwargs):
        """Override list to handle empty results gracefully"""
        queryset = self.filter_queryset(self.get_queryset())
        page = self.paginate_queryset(queryset)
        if page is not None:
            serializer = self.get_serializer(page, many=True)
            return self.get_paginated_response(serializer.data)
        
        serializer = self.get_serializer(queryset, many=True)
        return Response(serializer.data)
    
    @action(detail=False, methods=['get'])
    def by_member(self, request):
        """Get absenteeism metric for a specific member. Usage: /absenteeism-metrics/by_member/?member_id=1"""
        member_id = request.query_params.get('member_id')
        if not member_id:
            return Response(
                {'error': 'member_id query parameter is required'},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        try:
            metric = MemberAbsenteeismMetric.objects.get(member_id=member_id)
            serializer = self.get_serializer(metric)
            return Response(serializer.data)
        except MemberAbsenteeismMetric.DoesNotExist:
            return Response(
                {'error': f'No absenteeism metric found for member {member_id}'},
                status=status.HTTP_404_NOT_FOUND
            )
    
    @action(detail=False, methods=['post'])
    def recalculate_all(self, request):
        """
        Recalculate all absenteeism metrics.
        This rebuilds metrics for all members based on actual attendance data.
        """
        from members.utils import recalculate_all_absenteeism_metrics
        
        try:
            summary = recalculate_all_absenteeism_metrics()
            return Response({
                'success': True,
                'message': 'Absenteeism metrics recalculated',
                'summary': summary
            })
        except Exception as e:
            import logging
            logger = logging.getLogger(__name__)
            logger.error(f"Error recalculating metrics: {str(e)}", exc_info=True)
            return Response({
                'success': False,
                'error': str(e)
            }, status=status.HTTP_500_INTERNAL_SERVER_ERROR)


class PublicMemberRegistrationView(APIView):
    """
    Public endpoint for church members to register themselves.
    No authentication required.
    
    POST /api/public/register/
    
    Required fields:
    - full_name: Member's full name
    - phone: 10-digit phone number
    
    Optional fields:
    - email: Gmail address
    - date_of_birth: YYYY-MM-DD
    - sex: male/female
    - place_of_residence: Location
    - profession: Job/profession
    - department: Department choice
    - class_name: Class choice
    - committee: Committee choice
    - marital_status: single/married
    - baptised: boolean
    - confirmed: boolean
    """
    permission_classes = [AllowAny]
    
    def post(self, request):
        import re
        import logging
        logger = logging.getLogger(__name__)
        from church_site.views import get_site_content, normalize_site_content
        
        data = request.data.copy()
        published = normalize_site_content(get_site_content().published_content)
        form_config = published['member_form_config']
        
        # Required fields
        full_name = data.get('full_name', '').strip()
        phone = data.get('phone', '').strip()
        
        required_fields = form_config.get('required_fields', ['full_name', 'phone'])
        enabled_fields = form_config.get('enabled_fields', [])

        if not full_name and 'full_name' in required_fields:
            return Response(
                {'error': 'Full name is required'},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        if not phone:
            if 'phone' in form_config.get('required_fields', ['phone']):
                return Response(
                    {'error': 'Phone number is required'},
                    status=status.HTTP_400_BAD_REQUEST
                )
        
        # Validate phone: must be exactly 10 digits
        if phone:
            digits_only = re.sub(r'\D', '', phone)
            if len(digits_only) != 10:
                return Response(
                    {'error': f'Phone number must be exactly 10 digits. You entered {len(digits_only)} digit(s).'},
                    status=status.HTTP_400_BAD_REQUEST
                )
            data['phone'] = digits_only
        else:
            data['phone'] = ''
        
        # Validate email if provided: must be Gmail
        email = data.get('email', '').strip().lower() if data.get('email') else ''
        if email:
            if not email.endswith('@gmail.com'):
                return Response(
                    {'error': 'Only Gmail addresses are accepted. Please use a @gmail.com address.'},
                    status=status.HTTP_400_BAD_REQUEST
                )
            # Check for duplicate email
            if Member.objects.filter(email=email, is_visitor=False).exists():
                return Response(
                    {'error': 'A member with this email already exists in our system.'},
                    status=status.HTTP_400_BAD_REQUEST
                )
            data['email'] = email
        else:
            data['email'] = ''
        
        # Set is_visitor to False for self-registrations
        data['is_visitor'] = False
        
        # Validate and clean optional fields
        dynamic_options = form_config.get('options') or {}
        custom_data = data.get('custom_data')
        if not isinstance(custom_data, dict):
            custom_data = {}
        for custom_field in form_config.get('custom_fields', []):
            if custom_field.get('enabled', True) and custom_field.get('required'):
                value = custom_data.get(custom_field.get('key'))
                if value is None or (isinstance(value, str) and not value.strip()):
                    return Response(
                        {'error': f"{custom_field.get('label', 'Custom field')} is required"},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
        data['custom_data'] = custom_data

        if enabled_fields:
            for standard_field in (
                'date_of_birth', 'sex', 'phone', 'email', 'place_of_residence',
                'profession', 'department', 'class_name', 'committee',
                'marital_status', 'baptised', 'confirmed',
            ):
                if standard_field not in enabled_fields:
                    data.pop(standard_field, None)
        allowed_departments = (
            [item['value'] for item in dynamic_options.get('department', [])]
            or [item[0] for item in Member.DEPARTMENT_CHOICES]
        )
        allowed_classes = (
            [item['value'] for item in dynamic_options.get('class_name', [])]
            or [item[0] for item in Member.CLASS_CHOICES]
        )
        allowed_committees = (
            [item['value'] for item in dynamic_options.get('committee', [])]
            or [item[0] for item in Member.COMMITTEE_CHOICES]
        )
        allowed_sex = (
            [item['value'] for item in dynamic_options.get('sex', [])]
            or [item[0] for item in Member.SEX_CHOICES]
        )
        allowed_marital = (
            [item['value'] for item in dynamic_options.get('marital_status', [])]
            or [item[0] for item in Member.MARITAL_STATUS]
        )

        for choice_field in ('department', 'class_name', 'committee', 'sex', 'marital_status'):
            value = data.get(choice_field)
            if isinstance(value, list):
                data[choice_field] = ','.join(str(item) for item in value)
        
        choice_allowed = {
            'department': allowed_departments,
            'class_name': allowed_classes,
            'committee': allowed_committees,
            'sex': allowed_sex,
            'marital_status': allowed_marital,
        }
        for choice_field, allowed_values in choice_allowed.items():
            value = data.get(choice_field)
            if not value:
                continue
            values = [item.strip() for item in str(value).split(',') if item.strip()]
            data[choice_field] = ','.join(
                item for item in values if item in allowed_values
            )
        
        try:
            member = Member.objects.create(**data)
            logger.info(f"Public registration: new member {member.member_id} - {member.full_name}")
            
            return Response({
                'success': True,
                'message': f'Welcome, {member.full_name}! Your member ID is {member.member_id}.',
                'member': {
                    'id': member.id,
                    'member_id': member.member_id,
                    'full_name': member.full_name,
                    'qr_code_data': member.qr_code_data,
                }
            }, status=status.HTTP_201_CREATED)
            
        except Exception as e:
            logger.error(f"Public registration error: {str(e)}", exc_info=True)
            return Response(
                {'error': f'Registration failed: {str(e)}'},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )
