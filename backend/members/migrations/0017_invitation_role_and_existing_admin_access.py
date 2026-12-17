from django.conf import settings
from django.db import migrations, models


def preserve_existing_access(apps, schema_editor):
    app_label, model_name = settings.AUTH_USER_MODEL.split('.')
    user_model = apps.get_model(app_label, model_name)
    user_model.objects.using(schema_editor.connection.alias).all().update(is_staff=True)


class Migration(migrations.Migration):

    dependencies = [
        ('members', '0016_memberselfcheckinlink'),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.AddField(
            model_name='invitationcode',
            name='role',
            field=models.CharField(
                choices=[('staff', 'Staff'), ('admin', 'Admin')],
                default='admin',
                max_length=10,
            ),
            preserve_default=False,
        ),
        migrations.RunPython(preserve_existing_access, migrations.RunPython.noop),
        migrations.AlterField(
            model_name='invitationcode',
            name='role',
            field=models.CharField(
                choices=[('staff', 'Staff'), ('admin', 'Admin')],
                default='staff',
                max_length=10,
            ),
        ),
    ]
