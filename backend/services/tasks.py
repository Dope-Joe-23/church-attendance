"""
Celery tasks for services app.

This module contains asynchronous tasks like auto-marking members as absent
when service end times pass.
"""
from celery import shared_task
from django.utils import timezone
from django.db import transaction
from django.db.models import Q
import logging

logger = logging.getLogger(__name__)


@shared_task(bind=True, max_retries=3)
def auto_mark_absent_for_ended_services(self):
    """
    Periodic task that auto-marks absent for services that have ended.
    
    This task runs every 5 minutes and checks for services where:
    1. The service has an end_time
    2. Current time is past the end_time
    3. Members haven't checked in and haven't been marked absent
    
    It updates member absence tracking and creates alerts automatically.
    
    Returns:
        dict: Summary of marked members
    """
    try:
        from services.models import Service
        from attendance.models import Attendance
        from members.models import Member
        from members.utils import update_absenteeism_alerts
        
        now = timezone.localtime()
        today = now.date()
        current_time = now.time()

        ended_services = Service.objects.filter(
            date__isnull=False,
            end_time__isnull=False,
        ).filter(
            Q(date__lt=today)
            | Q(date=today, end_time__lte=current_time)
        ).order_by('date', 'end_time', 'id')
        
        summary = {
            'services_processed': 0,
            'total_members_marked': 0,
            'alerts_updated': 0,
            'errors': [],
        }
        
        for service in ended_services.iterator():
            try:
                marked_for_service = 0
                with transaction.atomic():
                    recorded_member_ids = Attendance.objects.filter(
                        service=service
                    ).values_list('member_id', flat=True)
                    members_without_attendance = Member.objects.filter(
                        is_visitor=False
                    ).exclude(pk__in=recorded_member_ids)

                    for member in members_without_attendance.iterator():
                        _, created = Attendance.objects.get_or_create(
                            member=member,
                            service=service,
                            defaults={
                                'status': 'absent',
                                'marked_by': 'auto',
                                'is_auto_marked': True,
                            },
                        )
                        if created:
                            update_absenteeism_alerts(member)
                            marked_for_service += 1

                summary['services_processed'] += 1
                summary['total_members_marked'] += marked_for_service
                summary['alerts_updated'] += marked_for_service
                logger.info(
                    'Auto-marked %s (%s): %s members marked absent',
                    service.name,
                    service.date,
                    marked_for_service,
                )
                
            except Exception as e:
                error_msg = f"Error processing service {service.id}: {str(e)}"
                logger.error(error_msg, exc_info=True)
                summary['errors'].append(error_msg)
        
        logger.info(f"Auto-mark absent task completed. Summary: {summary}")
        return summary
        
    except Exception as exc:
        logger.error(f"Error in auto_mark_absent_for_ended_services: {str(exc)}", exc_info=True)
        # Retry with exponential backoff
        raise self.retry(exc=exc, countdown=60)


@shared_task(bind=True)
def recalculate_all_alerts(self):
    """
    Task to recalculate all member alerts.
    
    This can be triggered manually or called after bulk attendance changes.
    Uses the new ratio-based alert system.
    
    Returns:
        dict: Summary of recalculation
    """
    try:
        from members.utils import recalculate_all_absenteeism_metrics
        
        logger.info("Starting recalculation of all member alerts...")
        summary = recalculate_all_absenteeism_metrics()
        logger.info(f"Alert recalculation complete: {summary}")
        
        return summary
        
    except Exception as exc:
        logger.error(f"Error in recalculate_all_alerts: {str(exc)}", exc_info=True)
        raise


@shared_task(bind=True)
def recalculate_member_alerts_async(self):
    """
    Async task to recalculate member alerts after service deletion.
    
    This is called asynchronously to avoid blocking the DELETE request
    when dealing with large numbers of members.
    
    Returns:
        dict: Summary of recalculation
    """
    try:
        from members.utils import recalculate_member_alerts
        
        logger.info("Starting async recalculation of member alerts (triggered by service deletion)...")
        summary = recalculate_member_alerts()
        logger.info(f"Alert recalculation complete: {summary}")
        
        return summary
        
    except Exception as exc:
        logger.error(f"Error in recalculate_member_alerts_async: {str(exc)}", exc_info=True)
        raise
