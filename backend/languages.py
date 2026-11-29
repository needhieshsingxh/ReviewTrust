"""Conservative review routing. Language decisions are independent of screening."""

import re
import unicodedata
from functools import lru_cache

DETECTOR = "indic-script+hinglish-lexicon+langid/1"
LABELS = {
    "en": "English", "hi": "Hindi", "hi-Latn": "Hinglish / Romanized Hindi",
    "bn": "Bengali", "ta": "Tamil", "te": "Telugu", "mr": "Marathi", "gu": "Gujarati",
    "pa": "Punjabi", "ml": "Malayalam", "kn": "Kannada", "und": "Undetermined",
}
SCRIPTS = {
    0x0980: "bn", 0x0A00: "pa", 0x0A80: "gu", 0x0B80: "ta",
    0x0C00: "te", 0x0C80: "kn", 0x0D00: "ml",
}
FLORES = {
    "hi": "hin_Deva", "hi-Latn": "hin_Deva", "mr": "mar_Deva",
    "bn": "ben_Beng", "pa": "pan_Guru", "gu": "guj_Gujr", "ta": "tam_Taml",
    "te": "tel_Telu", "kn": "kan_Knda", "ml": "mal_Mlym",
}

WORDS = re.compile(r"[A-Za-z]+")
MARATHI = frozenset("आहे आहेत नाही नव्हते चांगला चांगली चांगले मला आम्हाला हा ह्या हे पण मात्र याचा लवकर टिकली टिकते मिळाले".split())
HINDI = frozenset("है हैं नहीं था थी यह मुझे अच्छा अच्छी अच्छे लेकिन बहुत और नहीं चलता करती".split())
ROMAN = {
    "hai": "है", "hain": "हैं", "nahi": "नहीं", "nahin": "नहीं", "nhi": "नहीं", "mat": "मत",
    "achha": "अच्छा", "accha": "अच्छा", "acha": "अच्छा", "achhi": "अच्छी", "acchi": "अच्छी",
    "bahut": "बहुत", "bohot": "बहुत", "bhot": "बहुत", "lekin": "लेकिन", "magar": "मगर",
    "par": "पर", "aur": "और", "yeh": "यह", "ye": "ये", "woh": "वह", "mujhe": "मुझे",
    "mene": "मैंने", "maine": "मैंने", "kar": "कर", "karta": "करता", "karti": "करती",
    "karte": "करते", "kiya": "किया", "kaam": "काम", "theek": "ठीक", "thik": "ठीक",
    "kharaab": "खराब", "kharab": "खराब", "pasand": "पसंद", "chalta": "चलता",
    "chalti": "चलती", "chalega": "चलेगा", "chali": "चली", "chal": "चल", "gaya": "गया",
    "gayi": "गई", "raha": "रहा", "rahi": "रही", "tha": "था", "thi": "थी", "mein": "में",
    "wala": "वाला", "wali": "वाली", "paise": "पैसे", "paisa": "पैसा", "sahi": "सही",
    "mil": "मिल", "mila": "मिला", "aaya": "आया", "jaldi": "जल्दी", "phir": "फिर",
    "ka": "का", "ki": "की", "ke": "के", "se": "से", "tak": "तक", "ko": "को", "bhi": "भी",
    "sirf": "सिर्फ", "bilkul": "बिल्कुल", "zyada": "ज़्यादा", "kam": "कम", "thoda": "थोड़ा",
    "ghante": "घंटे", "ghanta": "घंटा", "din": "दिन", "baad": "बाद", "pehle": "पहले",
    "band": "बंद", "awaaz": "आवाज़", "samay": "समय", "lagta": "लगता", "lagi": "लगी",
    "laga": "लगा", "liya": "लिया", "sakta": "सकता", "sakti": "सकती", "hota": "होता",
    "badiya": "बढ़िया", "badhiya": "बढ़िया", "bewajah": "बेवजह", "dobara": "दोबारा",
}
ROMAN_MARKERS = frozenset(ROMAN) - set("mat par aur ye kar mil mein ka ki ke se tak ko din kam band".split())
ENGLISH_SHORT = frozenset(
    "a an the i it this is was do did does not no yes good great bad poor nice okay ok fine "
    "excellent terrible amazing average decent perfect love hate works worked working comfortable "
    "very really quite too enough well best worse worst broken helpful thanks product fast slow "
    "cheap expensive quality sound value buy received package solid brilliant awesome disappointing "
    "recommend fantastic horrible lovely super superb effective fake real genuine legit return stars cool".split()
)
ENGLISH_FUNCTIONS = frozenset("the this that with for from after before because and would could should were my our your".split())


@lru_cache(maxsize=1)
def classifier():
    from py3langid.langid import LanguageIdentifier, MODEL_FILE

    return LanguageIdentifier.from_model_file(MODEL_FILE, norm_probs=True)


def native_script(char):
    if unicodedata.name(char, "").startswith("LATIN "):
        return "latin"
    block = ord(char) & ~0x7F
    if block == 0x0900:
        return "devanagari"
    return SCRIPTS.get(block, "other")


def detect(text):
    scripts = {native_script(char) for char in text if char.isalpha()} - {"latin"}
    if not scripts:
        words = WORDS.findall(text.lower())
        if not words:
            return "und"
        marks = set(words) & ROMAN_MARKERS
        if len(marks) >= 2 or len(marks) == 1 and len(words) <= 3 and marks & {"achha", "accha", "acha", "badiya", "badhiya", "kharab", "nahi", "theek"}:
            return "hi-Latn"
        if len(words) <= 4 and (set(words) & ENGLISH_SHORT) and not marks:
            return "en"
        language, probability = classifier().classify(text[:1500])
        if not marks and (language == "en" and probability >= .25 or len(set(words) & ENGLISH_FUNCTIONS) >= 2 and probability < .8):
            return "en"
        return language if language != "en" and probability >= .8 and len(words) >= 4 else "und"
    if len(scripts) != 1 or "other" in scripts:
        return "und"
    script = scripts.pop()
    if script != "devanagari":
        return script
    words = set(re.findall(r"[\u0900-\u0963\u0971-\u097F]+", text))
    marathi, hindi = len(words & MARATHI), len(words & HINDI)
    if marathi != hindi:
        return "mr" if marathi > hindi else "hi"
    language, probability = classifier().classify(text[:1500])
    return language if language in {"hi", "mr"} and probability >= .65 else "und"


def roman_to_devanagari(text):
    # "band" is an English product term as well as Hindi for "closed/off".
    text = re.sub(r"\bband(?=\s+(?:ho|hota|ho\s+gaya|gaya|kar))", "बंद", text, flags=re.I)
    return WORDS.sub(lambda word: ROMAN.get(word[0].lower(), word[0]) if word[0].lower() != "band" else word[0], text)


def language_label(code):
    return LABELS.get(code, code or "Unavailable")
