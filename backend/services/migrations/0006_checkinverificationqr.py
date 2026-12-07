from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('services', '0005_service_checkin_token'),
    ]

    operations = [
        migrations.CreateModel(
            name='CheckinVerificationQR',
            fields=[
                ('id', models.PositiveSmallIntegerField(default=1, editable=False, primary_key=True, serialize=False)),
                ('token', models.CharField(max_length=64, unique=True)),
                ('rotation_period', models.CharField(
                    choices=[('week', '1 week'), ('month', '1 month'), ('year', '1 year')],
                    default='week',
                    max_length=10,
                )),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('expires_at', models.DateTimeField()),
            ],
        ),
    ]
