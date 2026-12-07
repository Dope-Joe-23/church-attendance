from rest_framework import serializers
from .models import CheckinLocation, Service


class ServiceSerializer(serializers.ModelSerializer):
    def validate(self, attrs):
        parent_service = attrs.get(
            'parent_service',
            getattr(self.instance, 'parent_service', None),
        )
        instance_date = attrs.get('date', getattr(self.instance, 'date', None))
        start_time = attrs.get('start_time', getattr(self.instance, 'start_time', None))

        if parent_service and instance_date and start_time:
            duplicates = Service.objects.filter(
                parent_service=parent_service,
                date=instance_date,
                start_time=start_time,
            )
            if self.instance:
                duplicates = duplicates.exclude(pk=self.instance.pk)
            if duplicates.exists():
                raise serializers.ValidationError({
                    'date': 'A session already exists for this service, date, and start time.',
                })

        return attrs

    class Meta:
        model = Service
        fields = [
            'id',
            'name',
            'date',
            'start_time',
            'end_time',
            'description',
            'location',
            'is_recurring',
            'recurrence_pattern',
            'parent_service',
            'created_at',
            'updated_at',
        ]
        read_only_fields = ['id', 'created_at', 'updated_at']


class ServiceDetailSerializer(serializers.ModelSerializer):
    class Meta:
        model = Service
        fields = [
            'id',
            'name',
            'date',
            'start_time',
            'end_time',
            'description',
            'location',
            'is_recurring',
            'recurrence_pattern',
            'parent_service',
            'generated_until',
            'created_at',
            'updated_at',
        ]
        read_only_fields = ['id', 'created_at', 'updated_at']


class CheckinLocationSerializer(serializers.ModelSerializer):
    latitude = serializers.DecimalField(
        max_digits=9,
        decimal_places=6,
        min_value=-90,
        max_value=90,
        allow_null=True,
    )
    longitude = serializers.DecimalField(
        max_digits=9,
        decimal_places=6,
        min_value=-180,
        max_value=180,
        allow_null=True,
    )
    radius_meters = serializers.IntegerField(min_value=10, max_value=500)
    is_configured = serializers.BooleanField(read_only=True)

    class Meta:
        model = CheckinLocation
        fields = ['latitude', 'longitude', 'radius_meters', 'is_configured', 'updated_at']
        read_only_fields = ['is_configured', 'updated_at']
