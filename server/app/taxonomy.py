"""Labels, synonyms, prompt templates and slot rules (spec §9.3, §10.2).

Category ids match the app's catalog (src/domain/catalog.ts) so a prediction can
be dropped straight into an item.
"""

CATEGORY_SLOT = {
    "tank": "top", "tshirt": "top", "polo": "top", "shirt": "top", "blouse": "top", "kurta": "top",
    "sweater": "top", "hoodie": "top",
    "cardigan": "layer", "blazer": "layer", "jacket": "layer", "denim_jacket": "layer", "coat": "layer", "puffer": "layer",
    "trousers": "bottom", "jeans": "bottom", "joggers": "bottom", "shorts": "bottom", "skirt": "bottom",
    "dress": "one_piece", "jumpsuit": "one_piece",
    "sneakers": "shoes", "shoes": "shoes", "loafers": "shoes", "boots": "shoes", "sandals": "shoes", "heels": "shoes",
    "cap": "accessory", "scarf": "accessory", "sunglasses": "accessory", "bag": "accessory",
}

CATEGORY_WARMTH = {
    "tank": 1, "tshirt": 1, "polo": 1, "shirt": 2, "blouse": 2, "kurta": 2, "sweater": 4, "hoodie": 4,
    "cardigan": 3, "blazer": 3, "jacket": 3, "denim_jacket": 3, "coat": 5, "puffer": 5,
    "trousers": 3, "jeans": 3, "joggers": 3, "shorts": 1, "skirt": 1, "dress": 2, "jumpsuit": 2,
    "sneakers": 2, "shoes": 2, "loafers": 2, "boots": 3, "sandals": 1, "heels": 1,
    "cap": 1, "scarf": 3, "sunglasses": 1, "bag": 1,
}

# Several phrasings per class; each is scored separately and the max wins (§9.3a).
CATEGORY_SYNONYMS = {
    "tank": ["tank top", "sleeveless top", "camisole"],
    "tshirt": ["t-shirt", "tee", "crew neck t-shirt"],
    "polo": ["polo shirt"],
    "shirt": ["button-up shirt", "dress shirt", "oxford shirt", "flannel shirt"],
    "blouse": ["blouse", "women's top"],
    "kurta": ["kurta", "kurti", "tunic"],
    "sweater": ["sweater", "jumper", "pullover", "knit sweater"],
    "hoodie": ["hoodie", "hooded sweatshirt", "sweatshirt"],
    "cardigan": ["cardigan"],
    "blazer": ["blazer", "suit jacket", "sport coat"],
    "jacket": ["light jacket", "windbreaker", "bomber jacket"],
    "denim_jacket": ["denim jacket", "jean jacket"],
    "coat": ["coat", "overcoat", "trench coat"],
    "puffer": ["puffer jacket", "down jacket", "quilted jacket"],
    "trousers": ["trousers", "pants", "chinos", "slacks"],
    "jeans": ["jeans", "denim pants"],
    "joggers": ["joggers", "track pants", "sweatpants"],
    "shorts": ["shorts"],
    "skirt": ["skirt"],
    "dress": ["dress", "saree", "gown"],
    "jumpsuit": ["jumpsuit", "co-ord set", "overalls"],
    "sneakers": ["sneakers", "trainers", "running shoes"],
    "shoes": ["dress shoes", "oxford shoes", "derby shoes"],
    "loafers": ["loafers", "moccasins"],
    "boots": ["boots", "ankle boots"],
    "sandals": ["sandals", "flip flops", "chappals"],
    "heels": ["high heels", "pumps", "flats"],
    "cap": ["cap", "hat", "beanie"],
    "scarf": ["scarf", "dupatta", "stole"],
    "sunglasses": ["sunglasses"],
    "bag": ["bag", "handbag", "backpack", "tote bag"],
}

PATTERNS = {
    "plain": ["solid color", "plain fabric", "no pattern"],
    "striped": ["stripes", "striped pattern", "pinstripes"],
    "checked": ["checks", "plaid", "tartan", "gingham"],
    "dotted": ["polka dots", "dots"],
    "floral": ["floral print", "flowers"],
    "graphic": ["graphic print", "logo print", "text print"],
}

STYLES = {
    "minimal": ["minimalist", "clean basic"],
    "street": ["streetwear", "urban casual"],
    "classic": ["classic timeless", "smart casual"],
    "sporty": ["sporty athletic", "gym wear"],
    "ethnic": ["traditional indian", "ethnic wear"],
    "boho": ["bohemian", "boho"],
    "preppy": ["preppy", "collegiate"],
    "formal": ["formal", "business formal"],
}

TEMPLATES = {
    "category": ["a photo of a {}.", "a product photo of a {}.", "a {} lying flat on a bed.",
                 "a {} on a hanger.", "a wrinkled {}.", "a close-up photo of a {}."],
    "pattern": ["a garment with {}.", "a piece of clothing with {}.", "fabric with {}."],
    "style": ["a {} piece of clothing.", "a {} garment.", "clothing in a {} style."],
    "warmth": ["a {} piece of clothing."],
    "gate": ["a photo of {}."],
}

WARMTH_PROMPTS = {
    1: ["light summer", "thin breathable"],
    3: ["mid-weight spring", "everyday"],
    5: ["heavy winter", "thick insulated warm"],
}

GATE_POSITIVE = ["clothing", "a garment", "shoes", "a bag", "a hat"]
GATE_NEGATIVE = ["a person's face", "a room", "a pet", "food", "a document", "a screenshot", "a landscape"]

# Confidence policy (§9.3): what the UI does with a calibrated top-1.
SOLID = 0.85
SUGGEST = 0.50
