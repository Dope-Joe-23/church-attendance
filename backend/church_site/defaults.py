from copy import deepcopy


DEFAULT_MEMBER_ID_PREFIX = 'MEM'


DEFAULT_SITE_CONTENT = {
    'church_name': 'Your Church',
    'tagline': 'Faith. Community. Service.',
    'location': 'Your community',
    'logo_url': '',
    'hero_title': 'Welcome to our church',
    'hero_body': 'A community of faith where you can worship, grow, and serve. We look forward to welcoming you.',
    'hero_image_url': '',
    'hero_video_url': '',
    'hero_slides': [],
    'history_image_url': '',
    'history': (
        'We are a community of faith committed to worship, fellowship, and serving our neighbors.'
    ),
    'statement_of_faith': '',
    'announcements': [],
    'programs': [],
    'gallery_items': [],
    'shop_url': '',
    'shop_intro': '',
    'shop_items': [],
    'address': '',
    'contact_email': '',
    'contact_phone': '',
    'facebook_url': '',
    'youtube_url': '',
    'primary_color': '#334155',
    'accent_color': '#d6a64f',
    'member_form_config': {
        'enabled_fields': [
            'full_name', 'date_of_birth', 'sex', 'phone', 'email',
            'place_of_residence', 'profession', 'department', 'class_name',
            'committee', 'marital_status', 'is_visitor', 'baptised', 'confirmed',
        ],
        'member_id_prefix': DEFAULT_MEMBER_ID_PREFIX,
        'required_fields': ['full_name', 'phone'],
        'selection_modes': {
            'department': 'single',
            'class_name': 'single',
            'committee': 'multiple',
            'sex': 'single',
            'marital_status': 'single',
        },
        'options': {
            'department': [
                {'value': 'administration', 'label': 'Administration'},
                {'value': 'children', 'label': "Children's Ministry"},
                {'value': 'media', 'label': 'Media'},
                {'value': 'music', 'label': 'Music'},
                {'value': 'outreach', 'label': 'Outreach'},
                {'value': 'ushering', 'label': 'Ushering'},
                {'value': 'worship', 'label': 'Worship'},
                {'value': 'youth', 'label': 'Youth Ministry'},
            ],
            'class_name': [],
            'committee': [
                {'value': 'audit', 'label': 'Audit'},
                {'value': 'events', 'label': 'Events'},
                {'value': 'finance', 'label': 'Finance'},
                {'value': 'outreach', 'label': 'Outreach'},
                {'value': 'projects', 'label': 'Projects'},
                {'value': 'welfare', 'label': 'Welfare'},
            ],
            'sex': [
                {'value': 'male', 'label': 'Male'},
                {'value': 'female', 'label': 'Female'},
            ],
            'marital_status': [
                {'value': 'single', 'label': 'Single'},
                {'value': 'married', 'label': 'Married'},
            ],
        },
        'custom_fields': [],
    },
}


def default_site_content():
    return deepcopy(DEFAULT_SITE_CONTENT)
