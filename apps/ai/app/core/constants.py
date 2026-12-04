from app.core.vietnam import PROVINCE_NAMES, PROVINCE_SYNONYMS, REGION_NAMES

# Text aliases for the compatibility RAG route. Province names come from the shared
# post-merger dataset; region membership comes exclusively from the locations tree.
DESTINATION_MAP = {
    'da lat': 'Đà Lạt', 'nha trang': 'Nha Trang', 'phu quoc': 'Phú Quốc', 'ha long': 'Hạ Long',
    'sa pa': 'Sa Pa', 'sapa': 'Sa Pa', 'quy nhon': 'Quy Nhơn', 'vung tau': 'Vũng Tàu',
    'phan thiet': 'Phan Thiết', 'mui ne': 'Mũi Né', 'con dao': 'Côn Đảo', 'hoi an': 'Hội An',
    'moc chau': 'Mộc Châu', 'buon ma thuot': 'Buôn Ma Thuột',
    **PROVINCE_NAMES,
    **REGION_NAMES,
    'viet nam': 'Việt Nam', 'vietnam': 'Việt Nam', 'vn': 'Việt Nam',

    # International & Typos
    'japan': 'japan', 'janpan': 'japan', 'japn': 'japan', 'nhat ban': 'japan', 'nhat': 'japan',
    'nhật bản': 'japan', 'nhật': 'japan',
    'tokyo': 'Tokyo', 'hokkaido': 'Hokkaido', 'iwate': 'Iwate', 'osaka': 'Osaka', 'kyoto': 'Kyoto',
    'han quoc': 'Hàn Quốc', 'korea': 'Hàn Quốc', 'han': 'Hàn Quốc', 'seoul': 'Seoul', 'busan': 'Busan', 'jeju': 'Jeju',
    'thai lan': 'Thái Lan', 'thailand': 'Thái Lan', 'thai': 'Thái Lan', 'bangkok': 'Bangkok', 'phuket': 'Phuket',
    'singapore': 'Singapore', 'sing': 'Singapore',
    'trung quoc': 'Trung Quốc', 'china': 'Trung Quốc', 'dai loan': 'Đài Loan', 'taiwan': 'Đài Loan'
}

DESTINATION_SYNONYMS = {
    'japan': ['japan', 'janpan', 'nhat ban', 'nhat', 'tokyo', 'osaka', 'kyoto', 'hokkaido', 'hokkaido1', 'iwate', 'aomori', 'kanagawa', 'kanto', 'tohoku'],
    'nhat ban': ['japan', 'janpan', 'nhat ban', 'nhat', 'tokyo', 'osaka', 'kyoto', 'hokkaido', 'hokkaido1', 'iwate', 'aomori', 'kanagawa', 'kanto', 'tohoku'],
    'nhat': ['japan', 'janpan', 'nhat ban', 'nhat', 'tokyo', 'osaka', 'kyoto', 'hokkaido', 'hokkaido1', 'iwate', 'aomori', 'kanagawa', 'kanto', 'tohoku'],
    'tokyo': ['tokyo', 'japan', 'nhat ban'],
    'hokkaido': ['hokkaido', 'hokkaido1', 'japan', 'nhat ban'],
    'iwate': ['iwate', 'tohoku', 'japan', 'nhat ban'],
    'sa pa': ['sa pa', 'sapa'],
    'sapa': ['sa pa', 'sapa'],
    'han quoc': ['han quoc', 'korea', 'han', 'seoul', 'busan', 'jeju'],
    'korea': ['han quoc', 'korea', 'han', 'seoul', 'busan', 'jeju'],
    'thai lan': ['thai lan', 'thailand', 'thai', 'bangkok', 'phuket'],
    'thailand': ['thai lan', 'thailand', 'thai', 'bangkok', 'phuket'],
    **PROVINCE_SYNONYMS,
    **{alias: [name] for alias, name in REGION_NAMES.items()},
}

STOP_WORDS = r'(?:có\s+tour|có\s+không|co\s+khong|có\s+hông|co\s+hong|có\s+ko|co\s+ko|có|co|k|ko|kh|khong|không|hông|hong|hơm|hom|hổng|nữa|nua|ạ|nhe|nhé|nha|a|á|ơi|oi|giá|gia|bao\s+nhiêu|bao\s+nhieu|nếu|neu|cho|thì|thi|tầm|tam|khoảng|khoang|\d+\s*(?:người\s*lớn|nguoi\s*lon|trẻ\s*em|tre\s*em|em\s*bé|em\s*be|người|nguoi|khách|khach|vé|ve|trẻ|tre|bé|be)|\d+\s*ngày)'

DEST_PATTERNS = [
    rf'(?:có\s+tour\s*(?:nào\s*)?(?:đi|di|đến|den|tới|toi|ở|o|tại|tai)\s+|tour\s*(?:nào\s*)?(?:đi|di|đến|den|tới|toi|ở|o|tại|tai)\s+|tìm\s+tour\s*(?:đi|di|đến|den|tới|toi)?\s+)([A-Za-zÀ-ỹ0-9\s]+?)(?:\s+{STOP_WORDS}|\s*$)',
    rf'\btour\s+([A-Za-zÀ-ỹ0-9\s]+?)(?:\s+{STOP_WORDS}|\s*$)',
    rf'\b(?:đi|di|đến|den|tới|toi)\s+([A-Za-zÀ-ỹ0-9\s]+?)(?:\s+{STOP_WORDS}|\s*$)',
]

INVALID_DESTS = {
    'nào', 'nao', 'gì', 'gi', 'sao', 'mấy', 'may', 'bao', 'nhiêu', 'nhieu', 'đâu', 'dau',
    'này', 'nay', 'đó', 'do', 'kia', 'giúp', 'giup', 'minh', 'mình', 'k', 'ko', 'khong', 'không',
    'hông', 'hong', 'nước ngoài', 'nuoc ngoai', 'trong nước', 'trong nuoc', 'quốc tế', 'quoc te',
    'thì', 'thi', 'nếu', 'neu', 'hỏi', 'hoi', 'xem'
}

ORDINAL = r'\b(?:tour|lua chon|lựa chọn) (dau tien|đầu tiên|thu nhat|thứ nhất|thu hai|thứ hai|thu ba|thứ ba|thu tu|thứ tư|thu nam|thứ năm|(?:(?:thu|thứ|so|số) )?[1-5])\b'

