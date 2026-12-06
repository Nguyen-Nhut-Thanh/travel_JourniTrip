"""
Prompts for refining CatVTON virtual try-on outputs with the configured GPT Image model.
"""


def build_tryon_refine_prompt(costume_name: str) -> str:
    """
    Instructs the multimodal image edit model how to use the 3 input images:
    1) CatVTON draft output (pose and garment placement)
    2) Original user photo (identity, face, hands, and original background)
    3) Original costume photo (exact patterns, embroidery, colors, and fabric)
    """
    return (
        f"You are given 3 reference images to produce one hyper-realistic virtual try-on photograph wearing '{costume_name}':\n"
        "- Image 1 (CatVTON draft): Use this as the structural layout showing how the costume fits the person's pose.\n"
        "- Image 2 (Original person photo): Strictly preserve the person's exact face, eyes, hair, skin tone, natural hands/fingers, and the original background.\n"
        "- Image 3 (Original costume photo): Restore the exact colors, embroidery, collar/sleeve details, patterns, and fabric texture of this costume onto the person.\n"
        "Fix any blurry textures, distorted hands, or color bleeding from Image 1 while keeping the result photorealistic and natural."
    )
