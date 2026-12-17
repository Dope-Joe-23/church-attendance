from copy import deepcopy


DEFAULT_SITE_CONTENT = {
    'church_name': 'WIS Sunyani',
    'tagline': 'Faith. Community. Service.',
    'location': 'Sunyani, Bono Region, Ghana',
    'logo_url': '',
    'hero_title': 'A community rooted in faith and growing together.',
    'hero_body': 'Join us for worship, fellowship, and service as we care for our community and grow together.',
    'hero_image_url': '',
    'hero_video_url': '',
    'hero_slides': [],
    'history_image_url': '',
    'history': (
        'Wesleyan International Society, Sunyani is a community of faith serving '
        'the Bono Region through worship, fellowship, and outreach.'
    ),
    'statement_of_faith': '',
    'announcements': [],
    'programs': [],
    'gallery_items': [],
    'shop_url': '',
    'shop_intro': '',
    'shop_items': [],
    'address': 'Sunyani, Bono Region, Ghana',
    'contact_email': '',
    'contact_phone': '',
    'facebook_url': '',
    'youtube_url': '',
    'primary_color': '#24106a',
    'accent_color': '#f3c316',
    'member_form_config': {
        'enabled_fields': [
            'full_name', 'date_of_birth', 'sex', 'phone', 'email',
            'place_of_residence', 'profession', 'department', 'class_name',
            'committee', 'marital_status', 'is_visitor', 'baptised', 'confirmed',
        ],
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
                {'value': 'technical', 'label': 'Technical'},
                {'value': 'media', 'label': 'Media'},
                {'value': 'echoes_of_grace', 'label': 'Echoes of Grace'},
                {'value': 'celestial_harmony_choir', 'label': 'Celestial Harmony Choir'},
                {'value': 'heavenly_vibes', 'label': 'Heavenly Vibes'},
                {'value': 'prayer_evangelism', 'label': 'Prayer and Evangelism'},
                {'value': 'visitor_care', 'label': 'Visitor Care'},
                {'value': 'protocol_ushering', 'label': 'Protocol & Ushering'},
            ],
            'class_name': [
                {'value': 'no_class', 'label': 'No Class'},
                {'value': 'airport', 'label': 'Airport'},
                {'value': 'abesim', 'label': 'Abesim'},
                {'value': 'old_abesim', 'label': 'Old Abesim'},
                {'value': 'asufufu_adomako', 'label': 'Asufufu / Adomako'},
                {'value': 'baakoniaba', 'label': 'Baakoniaba'},
                {'value': 'berlin_top_class_1', 'label': 'Berlin Top class 1'},
                {'value': 'berlin_top_class_2', 'label': 'Berlin Top class 2'},
                {'value': 'penkwase_class_1', 'label': 'Penkwase class 1'},
                {'value': 'penkwase_class_2', 'label': 'Penkwase class 2'},
                {'value': 'mayfair', 'label': 'Mayfair'},
                {'value': 'odumase', 'label': 'Odumase'},
                {'value': 'new_dormaa_kotokrom', 'label': 'New Dormaa / Kotokrom'},
                {'value': 'dumasua', 'label': 'Dumasua'},
                {'value': 'fiapre_class_1', 'label': 'Fiapre Class 1'},
                {'value': 'fiapre_class_2', 'label': 'Fiapre Class 2'},
                {'value': 'magazine', 'label': 'Magazine'},
                {'value': 'town_centre', 'label': 'Town Centre'},
                {'value': 'newtown_estate', 'label': 'Newtown/Estate'},
                {'value': 'distance', 'label': 'Distance'},
            ],
            'committee': [
                {'value': 'finance', 'label': 'Finance'},
                {'value': 'audit', 'label': 'Audit'},
                {'value': 'project', 'label': 'Project'},
                {'value': 'life_builders', 'label': 'Life Builders'},
                {'value': 'health', 'label': 'Health'},
                {'value': 'welfare', 'label': 'Welfare'},
                {'value': 'harvest', 'label': 'Harvest'},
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
