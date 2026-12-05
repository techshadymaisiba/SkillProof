from django.db import migrations
from django.utils.text import slugify

# The starting catalogue. Administrators can add, rename and remove entries in
# Django Admin afterwards; this migration only runs once.
CATALOGUE = {
    "Electrical Services": (
        "Installing, repairing and maintaining electrical systems.",
        ["Electrical installation", "Wiring and rewiring", "Fault diagnosis", "Lighting installation", "Solar panel installation"],
    ),
    "Plumbing": (
        "Water supply, drainage and fittings.",
        ["Pipe installation", "Leak detection and repair", "Drainage and sewer clearing", "Water heater installation", "Bathroom fittings"],
    ),
    "Automotive Repair": (
        "Servicing and repairing cars, motorbikes and light vehicles.",
        ["Engine repair", "Brake repair", "Vehicle diagnostics", "Suspension and steering", "Servicing and oil changes"],
    ),
    "Carpentry": (
        "Building and finishing things made of wood.",
        ["Furniture making", "Cabinet installation", "Wood finishing", "Roof framing", "Door and window fitting"],
    ),
    "Tailoring": (
        "Making, altering and repairing clothing and fabric goods.",
        ["Clothing alterations", "Garment construction", "Embroidery", "Uniform making", "Curtains and upholstery"],
    ),
    "Electronics Repair": (
        "Repairing phones, computers and other electronic devices.",
        ["Phone screen replacement", "Software troubleshooting", "Charging-port repair", "Laptop repair", "TV and audio repair"],
    ),
    "Welding": (
        "Joining and fabricating metal.",
        ["Arc welding", "Gate and grille fabrication", "Metal repair", "Structural steel work"],
    ),
    "Painting": (
        "Preparing and painting surfaces, inside and out.",
        ["Interior painting", "Exterior painting", "Surface preparation", "Decorative finishes"],
    ),
    "Masonry": (
        "Building with brick, block, stone and concrete.",
        ["Bricklaying", "Plastering", "Tiling", "Concrete work", "Paving"],
    ),
    "Appliance Repair": (
        "Repairing household and commercial appliances.",
        ["Washing machine repair", "Refrigerator repair", "Cooker and oven repair", "Microwave repair", "Air conditioner repair"],
    ),
}


def seed(apps, schema_editor):
    SkillCategory = apps.get_model("skills", "SkillCategory")
    Skill = apps.get_model("skills", "Skill")
    for category_name, (description, skills) in CATALOGUE.items():
        category, _ = SkillCategory.objects.get_or_create(
            name=category_name,
            defaults={"slug": slugify(category_name), "description": description},
        )
        for skill_name in skills:
            Skill.objects.get_or_create(
                category=category,
                name=skill_name,
                defaults={"slug": slugify(skill_name)},
            )


class Migration(migrations.Migration):

    dependencies = [("skills", "0001_initial")]

    operations = [migrations.RunPython(seed, migrations.RunPython.noop)]
