from django.urls import path

from .views import (
    ChurchSiteEditorView,
    ChurchSiteImageUploadView,
    PublishChurchSiteView,
    PublicChurchSiteView,
)

urlpatterns = [
    path('public/', PublicChurchSiteView.as_view(), name='public-church-site'),
    path('editor/', ChurchSiteEditorView.as_view(), name='church-site-editor'),
    path('editor/upload-image/', ChurchSiteImageUploadView.as_view(), name='church-site-image-upload'),
    path('editor/publish/', PublishChurchSiteView.as_view(), name='publish-church-site'),
]
