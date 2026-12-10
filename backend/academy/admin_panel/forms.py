"""Forms for administrator-managed account creation."""

from django import forms
from django.contrib.auth.forms import UserCreationForm
from django.contrib.auth.models import User
from django.core.exceptions import ValidationError


class AdminAccountCreateForm(UserCreationForm):
    ROLE_CHOICES = (
        ("student", "Student"),
        ("faculty", "Teacher"),
    )

    email = forms.EmailField(max_length=254)
    first_name = forms.CharField(max_length=150, label="Full name")
    role = forms.ChoiceField(choices=ROLE_CHOICES)

    class Meta(UserCreationForm.Meta):
        model = User
        fields = ("username", "email", "first_name")

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.fields["password1"].label = "Temporary password"
        self.fields["password2"].label = "Confirm temporary password"
        for field in self.fields.values():
            field.widget.attrs["class"] = (
                "w-full px-3 py-2.5 rounded-lg border border-line text-sm bg-background"
            )
        self.fields["password1"].widget.attrs["autocomplete"] = "new-password"
        self.fields["password2"].widget.attrs["autocomplete"] = "new-password"

    def clean_username(self):
        username = super().clean_username()
        if User.objects.filter(username__iexact=username).exists():
            raise ValidationError("A user with this User ID already exists.")
        return username

    def clean_email(self):
        email = self.cleaned_data["email"].strip().lower()
        if User.objects.filter(email__iexact=email).exists():
            raise ValidationError("A user with this email already exists.")
        return email

    def save(self, commit=True):
        user = super().save(commit=False)
        user.email = self.cleaned_data["email"]
        user.first_name = self.cleaned_data["first_name"].strip()
        if commit:
            user.save()
        return user
