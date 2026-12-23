"""Download the free assets (Poly Haven CC0) into media/truth/_assets/poly. Skips what is there.  python3 fetch_assets.py"""
import json, os, sys, urllib.request, concurrent.futures as cf
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '../..'))
OUT = os.path.join(ROOT, 'media/truth/_assets/poly')
UA = {'User-Agent': 'blender-truth-fetch'}
MODELS = '''ArmChair_01 SchoolChair_01 Shelf_01 Sofa_01 sofa_02 WoodenChair_01 alarm_clock_01 binder_notebook book_encyclopedia_set_01 boombox
brass_vase_01 calathea_orbifolia_01 ceramic_vase_01 ceramic_vase_02 ceramic_vase_03 classic_laptop clipboard decorative_book_set_01 desk_lamp_arm_01
dining_chair_02 drawer_cabinet fancy_picture_frame_01 fancy_picture_frame_02 food_apple_01 food_lime_01 gamepad hanging_picture_frame_01
hanging_picture_frame_02 jug_01 lightbulb_01 magnifying_glass_01 mantel_clock_01 measuring_tape_01 mid_century_lounge_chair modern_arm_chair_01
modern_ceiling_lamp_01 modern_wooden_cabinet office_notepads pachira_aquatica_01 plastic_thermos potted_plant_01 potted_plant_02 potted_plant_04
rubber_duck_toy scandinavian_masonry_heater screwdriver standing_picture_frame_01 standing_picture_frame_02 stationery_supplies steel_frame_shelves_01
Television_01 tea_set_01 television_02 vintage_stapler wall_clock wooden_bookshelf_worn wooden_bowl_01 wooden_display_shelves_01 wooden_stool_01
side_table_01 Camera_01 vintage_radio_transceiver wooden_candlestick portable_cassette_player round_spectacles modified_thermos'''.split()
HDRIS = '''lythwood_room lythwood_lounge hotel_room old_room small_empty_room_1 small_empty_house reading_room wooden_lounge comfy_cafe en_suite
artist_workshop warm_bar unfinished_office unfinished_office_night fireplace st_fagans_interior'''.split()
TEX = '''wood_table_001 wood_table_worn laminate_floor_02 oak_veneer_01 plywood wood_floor wood_floor_deck brown_leather fabric_pattern_05 fabric_pattern_07
painted_plaster_wall beige_wall_001 white_plaster_02 brick_wall_001 plastered_wall concrete_wall_003 dark_wood herringbone_parquet wood_cabinet_worn_long
denim_fabric denmin_fabric_02 terry_cloth cotton_jersey knitted_fleece'''.split()
def get(u):
    return urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=60).read()
def save(u, p):
    if os.path.exists(p) and os.path.getsize(p): return
    os.makedirs(os.path.dirname(p), exist_ok=True); b = get(u); open(p + '.part', 'wb').write(b); os.replace(p + '.part', p)
def safe(base, rel):
    p = os.path.normpath(os.path.join(base, rel)); assert p.startswith(base + os.sep), rel; return p
def files(i): return json.loads(get('https://api.polyhaven.com/files/' + i))
def model(i):
    d = os.path.join(OUT, 'models', i)
    if os.path.exists(d + '/ok'): return
    f = files(i)['gltf']; g = (f.get('1k') or f.get('2k'))['gltf']
    save(g['url'], os.path.join(d, i + '.gltf'))
    for r, x in g['include'].items(): save(x['url'], safe(d, r))
    open(d + '/ok', 'w').close()
def hdri(i): save(files(i)['hdri']['2k']['hdr']['url'], f'{OUT}/hdris/{i}.hdr')
def tex(i):
    f = files(i)
    for want, keys in dict(diff=('Diffuse', 'diffuse', 'col', 'col_01', 'col_1'), nor=('nor_gl',), rough=('Rough', 'rough')).items():
        k = next((k for k in keys if k in f), None)
        if k: save(f[k]['2k']['jpg']['url'], f'{OUT}/tex/{i}/{want}.jpg')
        elif want == 'diff': raise KeyError(list(f))
if __name__ == '__main__':
    jobs = [(model, m) for m in MODELS] + [(hdri, h) for h in HDRIS] + [(tex, t) for t in TEX]
    with cf.ThreadPoolExecutor(12) as ex:
        fs = {ex.submit(fn, a): a for fn, a in jobs}
        for f in cf.as_completed(fs):
            if f.exception(): print('FAIL', fs[f], repr(f.exception())[:150])
    print('done')
