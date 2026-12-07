from django.core.management.base import BaseCommand, CommandError

from services.tasks import auto_mark_absent_for_ended_services


class Command(BaseCommand):
    help = 'Mark absent members for sessions whose scheduled end time has passed'

    def handle(self, *args, **options):
        summary = auto_mark_absent_for_ended_services.run()

        self.stdout.write(
            self.style.SUCCESS(
                'Processed {services_processed} sessions; marked {total_members_marked} '
                'members absent.'.format(**summary)
            )
        )

        if summary['errors']:
            for error in summary['errors']:
                self.stderr.write(error)
            raise CommandError(
                f"Failed to process {len(summary['errors'])} ended session(s)."
            )
