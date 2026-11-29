# -*- coding: utf-8 -*-
"""把 static/data.json（原始資料，約 5MB）拆成網頁要用的小檔，只用標準函式庫。

  .venv\\Scripts\\python entries\\tools\\geomaster\\build_data.py

產生（不要手改）：
  static/data/countries.json        每個國家：代碼、地圖對應、街景覆蓋、地區、可上色或反查的文字特徵
  static/data/features/<特徵>.json   圖片特徵：{ISO 代碼: [圖片網址, …]}，只收有街景的國家

data.json 改了就重跑一次；tests/test_geomaster.py 會檢查產生的檔案跟 data.json 一致。
"""
import json
import sys
import unicodedata
from pathlib import Path

HERE = Path(__file__).resolve().parent
SOURCE = HERE / "static" / "data.json"
OUT = HERE / "static" / "data"

# data.json 的國家代號 → ISO 3166-1 alpha-2。帶重音的代號（curaçao、réunion…）跟沒帶的指向同一國
SLUG_TO_ISO = {
    "afghanistan": "AF", "aland": "AX", "åland": "AX", "albania": "AL", "algeria": "DZ", "american-samoa": "AS",
    "andorra": "AD", "angola": "AO", "anguilla": "AI", "antigua-and-barbuda": "AG", "argentina": "AR", "armenia": "AM",
    "aruba": "AW", "australia": "AU", "austria": "AT", "azerbaijan": "AZ", "bahamas": "BS", "bahrain": "BH",
    "bangladesh": "BD", "barbados": "BB", "belarus": "BY", "belgium": "BE", "belize": "BZ", "benin": "BJ",
    "bermuda": "BM", "bhutan": "BT", "bolivia": "BO", "bosnia-and-herzegovina": "BA", "botswana": "BW",
    "bouvet-island": "BV", "brazil": "BR", "british-indian-ocean-territory": "IO", "british-virgin-islands": "VG",
    "brunei": "BN", "bulgaria": "BG", "burkina-faso": "BF", "burundi": "BI", "cabo-verde": "CV", "cambodia": "KH",
    "cameroon": "CM", "canada": "CA", "caribbean-netherlands": "BQ", "cayman-islands": "KY",
    "central-african-republic": "CF", "chad": "TD", "chile": "CL", "china": "CN", "christmas-island": "CX",
    "cocos-islands": "CC", "cocos-(keeling)-islands": "CC", "colombia": "CO", "comoros": "KM", "cook-islands": "CK",
    "costa-rica": "CR", "côte-d’ivoire": "CI", "cote-divoire": "CI", "croatia": "HR", "cuba": "CU", "curacao": "CW",
    "curaçao": "CW", "cyprus": "CY", "czech-republic": "CZ", "democratic-republic-of-the-congo": "CD",
    "denmark": "DK", "djibouti": "DJ", "dominica": "DM", "dominican-republic": "DO", "ecuador": "EC", "egypt": "EG",
    "el-salvador": "SV", "equatorial-guinea": "GQ", "eritrea": "ER", "estonia": "EE", "eswatini": "SZ",
    "ethiopia": "ET", "falkland-islands": "FK", "faroe-islands": "FO", "fiji": "FJ", "finland": "FI", "france": "FR",
    "french-guiana": "GF", "french-polynesia": "PF", "french-southern-and-antarctic-lands": "TF", "gabon": "GA",
    "gambia": "GM", "georgia": "GE", "germany": "DE", "ghana": "GH", "gibraltar": "GI", "greece": "GR",
    "greenland": "GL", "grenada": "GD", "guadeloupe": "GP", "guam": "GU", "guatemala": "GT", "guernsey": "GG",
    "guinea": "GN", "guinea-bissau": "GW", "guyana": "GY", "haiti": "HT", "heard-island-and-mcdonald-islands": "HM",
    "honduras": "HN", "hong-kong": "HK", "hungary": "HU", "iceland": "IS", "india": "IN", "indonesia": "ID",
    "iran": "IR", "iraq": "IQ", "ireland": "IE", "isle-of-man": "IM", "israel": "IL", "italy": "IT", "jamaica": "JM",
    "japan": "JP", "jersey": "JE", "jordan": "JO", "kazakhstan": "KZ", "kenya": "KE", "kiribati": "KI", "kosovo": "XK",
    "kuwait": "KW", "kyrgyzstan": "KG", "laos": "LA", "latvia": "LV", "lebanon": "LB", "lesotho": "LS",
    "liberia": "LR", "libya": "LY", "liechtenstein": "LI", "lithuania": "LT", "luxembourg": "LU", "macao": "MO",
    "madagascar": "MG", "malawi": "MW", "malaysia": "MY", "maldives": "MV", "mali": "ML", "malta": "MT",
    "marshall-islands": "MH", "martinique": "MQ", "mauritania": "MR", "mauritius": "MU", "mayotte": "YT",
    "mexico": "MX", "micronesia": "FM", "moldova": "MD", "monaco": "MC", "mongolia": "MN", "montenegro": "ME",
    "montserrat": "MS", "morocco": "MA", "mozambique": "MZ", "myanmar": "MM", "namibia": "NA", "nauru": "NR",
    "nepal": "NP", "netherlands": "NL", "new-caledonia": "NC", "new-zealand": "NZ", "nicaragua": "NI", "niger": "NE",
    "nigeria": "NG", "niue": "NU", "norfolk-island": "NF", "north-korea": "KP", "north-macedonia": "MK",
    "northern-mariana-islands": "MP", "norway": "NO", "oman": "OM", "pakistan": "PK", "palau": "PW",
    "palestine": "PS", "panama": "PA", "papua-new-guinea": "PG", "paraguay": "PY", "peru": "PE",
    "philippines": "PH", "pitcairn-islands": "PN", "poland": "PL", "portugal": "PT", "puerto-rico": "PR",
    "qatar": "QA", "republic-of-the-congo": "CG", "reunion": "RE", "réunion": "RE", "romania": "RO", "russia": "RU",
    "rwanda": "RW", "saint-barthélemy": "BL", "saint-helena": "SH", "saint-kitts-and-nevis": "KN",
    "saint-lucia": "LC", "saint-martin": "MF", "saint-pierre-and-miquelon": "PM",
    "saint-vincent-and-the-grenadines": "VC", "samoa": "WS", "san-marino": "SM", "sao-tome-and-principe": "ST",
    "são-tomé-and-príncipe": "ST", "saudi-arabia": "SA", "senegal": "SN", "serbia": "RS", "seychelles": "SC",
    "sierra-leone": "SL", "singapore": "SG", "sint-maarten": "SX", "slovakia": "SK", "slovenia": "SI",
    "solomon-islands": "SB", "somalia": "SO", "south-africa": "ZA",
    "south-georgia-and-the-south-sandwich-islands": "GS", "south-korea": "KR", "south-sudan": "SS", "spain": "ES",
    "sri-lanka": "LK", "sudan": "SD", "suriname": "SR", "svalbard-and-jan-mayen": "SJ", "sweden": "SE",
    "switzerland": "CH", "syria": "SY", "taiwan": "TW", "tajikistan": "TJ", "tanzania": "TZ", "thailand": "TH",
    "timor-leste": "TL", "togo": "TG", "tokelau": "TK", "tonga": "TO", "trinidad-and-tobago": "TT", "tunisia": "TN",
    "turkey": "TR", "turkmenistan": "TM", "turks-and-caicos-islands": "TC", "tuvalu": "TV", "uganda": "UG",
    "ukraine": "UA", "united-arab-emirates": "AE", "united-kingdom": "GB", "united-states": "US",
    "united-states-minor-outlying-islands": "UM", "united-states-virgin-islands": "VI", "uruguay": "UY",
    "uzbekistan": "UZ", "vanuatu": "VU", "vatican-city": "VA", "venezuela": "VE", "vietnam": "VN",
    "wallis-and-futuna": "WF", "western-sahara": "EH", "yemen": "YE", "zambia": "ZM", "zimbabwe": "ZW",
}

# ISO alpha-2 → world-atlas@2.0.2 countries-50m 的國家 id（ISO 數字代碼；科索沃沒有代碼，用名稱）。
# 2026-11-30 在瀏覽器裡逐一對過 world-atlas 的國家名稱。
TOPO_ID = json.loads("""{"AD":"020","AE":"784","AF":"004","AG":"028","AI":"660","AL":"008","AM":"051","AO":"024","AR":"032",
"AS":"016","AT":"040","AU":"036","AW":"533","AX":"248","AZ":"031","BA":"070","BB":"052","BD":"050","BE":"056","BF":"854",
"BG":"100","BH":"048","BI":"108","BJ":"204","BL":"652","BM":"060","BN":"096","BO":"068","BR":"076","BS":"044","BT":"064",
"BW":"072","BY":"112","BZ":"084","CA":"124","CD":"180","CF":"140","CG":"178","CH":"756","CI":"384","CK":"184","CL":"152",
"CM":"120","CN":"156","CO":"170","CR":"188","CU":"192","CV":"132","CW":"531","CY":"196","CZ":"203","DE":"276","DJ":"262",
"DK":"208","DM":"212","DO":"214","DZ":"012","EC":"218","EE":"233","EG":"818","EH":"732","ER":"232","ES":"724","ET":"231",
"FI":"246","FJ":"242","FK":"238","FM":"583","FO":"234","FR":"250","GA":"266","GB":"826","GD":"308","GE":"268","GG":"831",
"GH":"288","GL":"304","GM":"270","GN":"324","GQ":"226","GR":"300","GS":"239","GT":"320","GU":"316","GW":"624","GY":"328",
"HK":"344","HM":"334","HN":"340","HR":"191","HT":"332","HU":"348","ID":"360","IE":"372","IL":"376","IM":"833","IN":"356",
"IO":"086","IQ":"368","IR":"364","IS":"352","IT":"380","JE":"832","JM":"388","JO":"400","JP":"392","KE":"404","KG":"417",
"KH":"116","KI":"296","KM":"174","KN":"659","KP":"408","KR":"410","KW":"414","KY":"136","KZ":"398","LA":"418","LB":"422",
"LC":"662","LI":"438","LK":"144","LR":"430","LS":"426","LT":"440","LU":"442","LV":"428","LY":"434","MA":"504","MC":"492",
"MD":"498","ME":"499","MF":"663","MG":"450","MH":"584","MK":"807","ML":"466","MM":"104","MN":"496","MO":"446","MP":"580",
"MR":"478","MS":"500","MT":"470","MU":"480","MV":"462","MW":"454","MX":"484","MY":"458","MZ":"508","NA":"516","NC":"540",
"NE":"562","NF":"574","NG":"566","NI":"558","NL":"528","NO":"578","NP":"524","NR":"520","NU":"570","NZ":"554","OM":"512",
"PA":"591","PE":"604","PF":"258","PG":"598","PH":"608","PK":"586","PL":"616","PM":"666","PN":"612","PR":"630","PS":"275",
"PT":"620","PW":"585","PY":"600","QA":"634","RO":"642","RS":"688","RU":"643","RW":"646","SA":"682","SB":"090","SC":"690",
"SD":"729","SE":"752","SG":"702","SH":"654","SI":"705","SK":"703","SL":"694","SM":"674","SN":"686","SO":"706","SR":"740",
"SS":"728","ST":"678","SV":"222","SX":"534","SY":"760","SZ":"748","TC":"796","TD":"148","TF":"260","TG":"768","TH":"764",
"TJ":"762","TL":"626","TM":"795","TN":"788","TO":"776","TR":"792","TT":"780","TW":"158","TZ":"834","UA":"804","UG":"800",
"US":"840","UY":"858","UZ":"860","VA":"336","VC":"670","VE":"862","VG":"092","VI":"850","VN":"704","VU":"548","WF":"876",
"WS":"882","XK":"Kosovo","YE":"887","ZA":"710","ZM":"894","ZW":"716"}""")

# world-atlas 50m 沒有形狀的地區：在地圖上畫圓點（緯度, 經度）
POINTS = {
    "CX": (-10.49, 105.62), "CC": (-12.16, 96.87), "GF": (3.93, -53.13), "GI": (36.14, -5.35), "MQ": (14.64, -61.02),
    "RE": (-21.11, 55.53), "GP": (16.25, -61.58), "YT": (-12.83, 45.17), "BQ": (12.18, -68.24), "TK": (-9.2, -171.85),
    "TV": (-7.11, 177.65), "SJ": (78.22, 15.65), "BV": (-54.42, 3.36), "UM": (19.28, 166.65),
}

REGIONS = {
    "歐洲": "AD AL AT AX BA BE BG BY CH CY CZ DE DK EE ES FI FO FR GB GG GI GR HR HU IE IM IS IT JE LI LT LU LV MC MD ME "
            "MK MT NL NO PL PT RO RS RU SE SI SJ SK SM UA VA XK",
    "亞洲": "AE AF AM AZ BD BH BN BT CN GE HK ID IL IN IO IQ IR JO JP KG KH KP KR KW KZ LA LB LK MM MN MO MV MY NP OM PH "
            "PK PS QA SA SG SY TH TJ TL TM TR TW UZ VN YE CX CC",
    "非洲": "AO BF BI BJ BW CD CF CG CI CM CV DJ DZ EG EH ER ET GA GH GM GN GQ GW KE KM LR LS LY MA MG ML MR MU MW MZ NA "
            "NE NG RE RW SC SD SH SL SN SO SS ST SZ TD TG TN TZ UG YT ZA ZM ZW",
    "北美與中美": "AG AI AW BB BL BM BQ BS BZ CA CR CU CW DM DO GD GL GP GT HN HT JM KN KY LC MF MQ MS MX NI PA PM PR SV SX "
                  "TC TT US VC VG VI",
    "南美": "AR BO BR CL CO EC FK GF GS GY PE PY SR UY VE",
    "大洋洲": "AS AU CK FJ FM GU KI MH MP NC NF NR NU NZ PF PG PN PW SB TK TO TV UM VU WF WS",
    "南極與南方島嶼": "AQ BV HM TF",
}
REGION_OF = {iso: name for name, codes in REGIONS.items() for iso in codes.split()}

VALUE_FIELDS = ["Drivingside", "Lines", "Snow"]          # 一國一個值：依值上色
MULTI_FIELDS = ["CameraGens", "Years"]                   # 一國多個值：選一個值，亮有這個值的國家
LOOKUP_FIELDS = ["Domains", "Phonenumbers", "Streetsuffix"]  # 反查：輸入值找國家


def as_list(value):
    values = value if isinstance(value, list) else [value]
    return [str(v).strip() for v in values if v not in (None, "") and str(v).strip().lower() != "nothing"]


def coverage_of(entry):
    raw = as_list((entry.get("metadata", {}).get("Coverage") or {}).get("value"))
    raw = raw[0] if raw else "No Coverage"
    return "none" if raw == "No Coverage" else "rare" if "Rare" in raw else "full"


def plonkit_slug(slug):
    """Plonk It 的網址用不帶重音的代號（plonkit.net/japan）。"""
    plain = unicodedata.normalize("NFKD", slug).encode("ascii", "ignore").decode()
    return plain.replace("(", "").replace(")", "").replace("’", "")


def build(source=SOURCE, out=OUT):
    data = json.loads(Path(source).read_text(encoding="utf-8"))
    chosen = {}
    for slug, entry in data.items():
        iso = SLUG_TO_ISO.get(slug)
        if not iso:
            continue  # africa、asia 這類洲名不是國家
        rank = ({"full": 2, "rare": 1, "none": 0}[coverage_of(entry)], len(entry.get("features") or {}))
        if iso not in chosen or rank > chosen[iso][0]:
            chosen[iso] = (rank, slug, entry)

    countries, features = [], {}
    for iso in sorted(chosen):
        _, slug, entry = chosen[iso]
        meta = entry.get("metadata") or {}
        coverage = coverage_of(entry)
        item = {"iso": iso, "slug": plonkit_slug(slug), "coverage": coverage, "region": REGION_OF.get(iso, "其他")}
        if iso in TOPO_ID:
            item["topo"] = TOPO_ID[iso]
        if iso in POINTS:
            item["point"] = list(POINTS[iso])
        for field in VALUE_FIELDS:
            values = as_list((meta.get(field) or {}).get("value"))
            if values:
                item[field] = values[0]
        for field in MULTI_FIELDS + LOOKUP_FIELDS:
            values = as_list((meta.get(field) or {}).get("value"))
            if values:
                item[field] = values
        countries.append(item)
        if coverage == "none":
            continue
        for key, images in (entry.get("features") or {}).items():
            urls = [img["original_url"] for img in images or [] if img.get("original_url")]
            if urls:
                features.setdefault(key, {})[iso] = urls

    out = Path(out)
    (out / "features").mkdir(parents=True, exist_ok=True)
    dump = lambda obj: json.dumps(obj, ensure_ascii=False, separators=(",", ":"), sort_keys=True) + "\n"
    (out / "countries.json").write_text(dump(countries), encoding="utf-8")
    for old in (out / "features").glob("*.json"):
        if old.stem not in features:
            old.unlink()
    for key, by_iso in features.items():
        (out / "features" / f"{key}.json").write_text(dump(by_iso), encoding="utf-8")
    return countries, features


if __name__ == "__main__":
    countries, features = build(*(sys.argv[1:3]))
    print(f"countries.json：{len(countries)} 個國家／地區；features/：{len(features)} 個圖片特徵")
