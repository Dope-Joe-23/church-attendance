from django.db import migrations, models
from django.db.migrations.state import ModelState


LEGACY_TENANT_COLUMNS = (
    ('services', 'Service'),
    ('attendance', 'Attendance'),
    ('members', 'Member'),
    ('members', 'InvitationCode'),
)


def remove_legacy_tenant_columns(apps, schema_editor):
    connection = schema_editor.connection
    existing_tables = set(connection.introspection.table_names())

    for app_label, model_name in LEGACY_TENANT_COLUMNS:
        model = apps.get_model(app_label, model_name)
        table_name = model._meta.db_table
        if table_name not in existing_tables:
            continue

        with connection.cursor() as cursor:
            columns = {
                column.name
                for column in connection.introspection.get_table_description(cursor, table_name)
            }
            if 'tenant_id' not in columns:
                continue

            quoted_table = schema_editor.quote_name(table_name)
            quoted_column = schema_editor.quote_name('tenant_id')
            cursor.execute(
                f'SELECT COUNT(DISTINCT {quoted_column}) FROM {quoted_table} '
                f'WHERE {quoted_column} IS NOT NULL'
            )
            tenant_count = cursor.fetchone()[0]
            if tenant_count > 1:
                raise RuntimeError(
                    f'Cannot remove multi-tenant data from {table_name}; '
                    'migrate or export each tenant before using the single-tenant app.'
                )

            if model_name == 'Member':
                quoted_member_id = schema_editor.quote_name('member_id')
                cursor.execute(
                    f'SELECT COUNT(*) FROM ('
                    f'SELECT {quoted_member_id} FROM {quoted_table} '
                    f'GROUP BY {quoted_member_id} HAVING COUNT(*) > 1'
                    f')'
                )
                if cursor.fetchone()[0]:
                    raise RuntimeError(
                        'Cannot restore global member ID uniqueness because duplicate IDs exist.'
                    )

            constraints = connection.introspection.get_constraints(cursor, table_name)

        if connection.vendor != 'sqlite':
            for name, constraint in constraints.items():
                if 'tenant_id' not in (constraint.get('columns') or []):
                    continue
                quoted_name = schema_editor.quote_name(name)
                if connection.vendor == 'postgresql':
                    if constraint.get('foreign_key') or (
                        constraint.get('unique') and not constraint.get('index')
                    ):
                        schema_editor.execute(
                            f'ALTER TABLE {quoted_table} DROP CONSTRAINT {quoted_name}'
                        )
                    elif constraint.get('index'):
                        schema_editor.execute(f'DROP INDEX {quoted_name}')
                elif connection.vendor == 'mysql':
                    if constraint.get('foreign_key'):
                        schema_editor.execute(
                            f'ALTER TABLE {quoted_table} DROP FOREIGN KEY {quoted_name}'
                        )
                    elif constraint.get('index') or constraint.get('unique'):
                        schema_editor.execute(
                            f'ALTER TABLE {quoted_table} DROP INDEX {quoted_name}'
                        )

        model_state = ModelState.from_model(model)
        model_state.fields['tenant_id'] = models.BigIntegerField(
            db_column='tenant_id',
            db_index=True,
            editable=False,
            null=True,
        )
        legacy_model = model_state.render(apps)
        schema_editor.remove_field(
            legacy_model,
            legacy_model._meta.get_field('tenant_id'),
        )

    member_model = apps.get_model('members', 'Member')
    member_table = member_model._meta.db_table
    with connection.cursor() as cursor:
        constraints = connection.introspection.get_constraints(cursor, member_table)
        has_unique_member_id = any(
            constraint.get('unique') and constraint.get('columns') == ['member_id']
            for constraint in constraints.values()
        )
        if not has_unique_member_id:
            quoted_table = schema_editor.quote_name(member_table)
            quoted_member_id = schema_editor.quote_name('member_id')
            schema_editor.execute(
                f'CREATE UNIQUE INDEX {schema_editor.quote_name("master_member_id_unique")} '
                f'ON {quoted_table} ({quoted_member_id})'
            )


class Migration(migrations.Migration):

    dependencies = [
        ('attendance', '0003_attendance_marked_by'),
        ('members', '0013_alter_memberabsenteeismmetric_options'),
        ('services', '0006_checkinverificationqr'),
    ]

    operations = [
        migrations.RunPython(remove_legacy_tenant_columns),
    ]
