from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ('members', '0014_caremessageconfiguration_and_more'),
    ]

    operations = [
        migrations.AddField(
            model_name='member',
            name='custom_data',
            field=models.JSONField(blank=True, default=dict),
        ),
    ]
