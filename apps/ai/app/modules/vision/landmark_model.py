import io
import json
import hashlib
from pathlib import Path
from PIL import Image, ImageOps, ImageSequence
import torch
from torch import nn
from torchvision import models, transforms

WEIGHTS = models.ResNet50_Weights.IMAGENET1K_V2
PREPROCESSING = {
    "weights": "IMAGENET1K_V2",
    "resize_short_edge": 232,
    "crop_size": 224,
    "mean": [0.485, 0.456, 0.406],
    "std": [0.229, 0.224, 0.225],
    "exif_transpose": True,
    "alpha_background": "white",
    "color_mode": "RGB",
}

MAX_IMAGE_BYTES = 10 * 1024 * 1024
MAX_IMAGE_PIXELS = 25_000_000
MIN_SHORT_EDGE = 64

LANDMARK_CITY_MAP: dict[str, dict[str, object]] = {
    "cao_dai_temple": {"city_province": "Tây Ninh", "aliases": ["Tòa Thánh Tây Ninh", "Tòa Thánh Cao Đài"]},
    "crazy_house": {"city_province": "Đà Lạt", "aliases": ["Biệt thự Hằng Nga", "Crazy House"]},
    "dalat_railway_station": {"city_province": "Đà Lạt", "aliases": ["Ga Đà Lạt"]},
    "lam_vien_square": {"city_province": "Đà Lạt", "aliases": ["Quảng trường Lâm Viên"]},
    "world_coffee_museum": {"city_province": "Đắk Lắk", "aliases": ["Bảo tàng Thế giới Cà phê", "Buôn Ma Thuột"]},
    "ben_thanh_market": {"city_province": "Hồ Chí Minh", "aliases": ["Chợ Bến Thành", "Bến Thành"]},
    "dragon_bridge": {"city_province": "Đà Nẵng", "aliases": ["Cầu Rồng"]},
    "golden_bridge": {"city_province": "Đà Nẵng", "aliases": ["Cầu Vàng", "Bà Nà Hills", "Bà Nà"]},
    "hanoi_opera_house": {"city_province": "Hà Nội", "aliases": ["Nhà hát Lớn Hà Nội", "Nhà hát Lớn"]},
    "ho_chi_minh_mausoleum": {"city_province": "Hà Nội", "aliases": ["Lăng Chủ tịch Hồ Chí Minh", "Lăng Bác"]},
    "japanese_covered_bridge": {"city_province": "Hội An", "aliases": ["Chùa Cầu Hội An", "Chùa Cầu", "Lai Viễn Kiều"]},
    "ngo_mon_gate": {"city_province": "Huế", "aliases": ["Ngọ Môn Huế", "Ngọ Môn", "Đại Nội Huế"]},
    "one_pillar_pagoda": {"city_province": "Hà Nội", "aliases": ["Chùa Một Cột"]},
    "reunification_palace": {"city_province": "Hồ Chí Minh", "aliases": ["Dinh Độc Lập", "Hội trường Thống Nhất"]},
    "saigon_central_post_office": {"city_province": "Hồ Chí Minh", "aliases": ["Bưu điện Trung tâm Sài Gòn", "Bưu điện Thành phố"]},
    "saigon_notre_dame": {"city_province": "Hồ Chí Minh", "aliases": ["Nhà thờ Đức Bà Sài Gòn", "Nhà thờ Đức Bà"]},
    "temple_of_literature": {"city_province": "Hà Nội", "aliases": ["Văn Miếu – Quốc Tử Giám", "Văn Miếu", "Quốc Tử Giám"]},
    "the_huc_bridge": {"city_province": "Hà Nội", "aliases": ["Cầu Thê Húc", "Hồ Hoàn Kiếm", "Đền Ngọc Sơn"]},
    "thien_mu_pagoda": {"city_province": "Huế", "aliases": ["Chùa Thiên Mụ"]},
    "truong_tien_bridge": {"city_province": "Huế", "aliases": ["Cầu Trường Tiền", "Cầu Tràng Tiền"]},
}


def read_json(path: Path) -> dict | list:
    return json.loads(Path(path).read_text(encoding="utf-8-sig"))


def file_sha256(path: Path) -> str:
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def device_for(name: str = "auto") -> torch.device:
    if name == "auto":
        return torch.device("cuda" if torch.cuda.is_available() else "cpu")
    if name == "cuda" and not torch.cuda.is_available():
        raise RuntimeError("CUDA requested but unavailable")
    return torch.device(name)


def build_model(classes: int, pretrained: bool = False) -> nn.Module:
    model = models.resnet50(weights=WEIGHTS if pretrained else None)
    model.fc = nn.Linear(model.fc.in_features, classes)
    return model


def extract_features(model: nn.Module, x: torch.Tensor) -> torch.Tensor:
    x = model.maxpool(model.relu(model.bn1(model.conv1(x))))
    x = model.layer4(model.layer3(model.layer2(model.layer1(x))))
    return torch.flatten(model.avgpool(x), 1)


def eval_transform():
    return WEIGHTS.transforms()


def decode_image_bytes(data: bytes) -> Image.Image:
    """Decode and validate uploaded image bytes into an RGB PIL Image."""
    if not data:
        raise ValueError("Tệp ảnh rỗng.")
    if len(data) > MAX_IMAGE_BYTES:
        raise ValueError("Ảnh vượt quá giới hạn 10 MB.")
    try:
        with Image.open(io.BytesIO(data)) as image:
            if image.format not in {"JPEG", "PNG", "WEBP"}:
                raise ValueError("Chỉ hỗ trợ ảnh JPEG, PNG hoặc WEBP.")
            if getattr(image, "is_animated", False) and sum(1 for _ in ImageSequence.Iterator(image)) > 1:
                raise ValueError("Không hỗ trợ ảnh động.")
            width, height = image.size
            if width * height > MAX_IMAGE_PIXELS:
                raise ValueError("Độ phân giải ảnh vượt quá 25 megapixel.")
            if min(width, height) < MIN_SHORT_EDGE:
                raise ValueError("Ảnh quá nhỏ (cạnh ngắn tối thiểu 64 pixel).")
            image.load()
            image = ImageOps.exif_transpose(image)
            if image.mode in ("RGBA", "LA") or "transparency" in image.info:
                rgba = image.convert("RGBA")
                bg = Image.new("RGBA", rgba.size, "white")
                image = Image.alpha_composite(bg, rgba)
            return image.convert("RGB")
    except ValueError:
        raise
    except Exception as exc:
        raise ValueError("Không thể đọc tệp ảnh hợp lệ.") from exc
