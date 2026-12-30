# Papiertüte des Shops als 3D-Modell. Braucht: pip install bpy pillow numpy (Python 3.13)
# Aus dem Ordner des Shops: python werkzeug/tuete.py <Zielordner> 1000 128, danach als WebP nach bilder/tuete-*.webp (700 px) und bilder/klein (400 px)
# Zwei Ebenen: hinten (Innenseite, Schatten am Boden) und vorn. Dazwischen legt der Shop die Snacks.
import bpy, math, sys, json
from mathutils import noise, Vector
from bpy_extras.object_utils import world_to_camera_view
from PIL import Image, ImageDraw
OUT = sys.argv[1]; BR = int(sys.argv[2]) if len(sys.argv) > 2 else 450; SA = int(sys.argv[3]) if len(sys.argv) > 3 else 48
LOGO = "bilder/app-512.png"
W, D, H = 1.0, .52, 1.2
bpy.ops.wm.read_factory_settings(use_empty=True); S = bpy.context.scene
ss = lambda a, b, x: (lambda t: t*t*(3-2*t))(min(1, max(0, (x-a)/(b-a))))

def knick(u, v, x):  # weiche Knitterfalten
    p = Vector((x*2.1, u*2.6, v*2.6)); r = 0
    for f, a in ((1, .017), (2.3, .009), (5, .003)): r += a*(1-2*abs(noise.noise(p*f)))
    return r
def flaeche(seite, u, z):
    """Punkt auf der Tüte. seite: v h r l, u 0..1, z 0..H"""
    h = z/H; rand = ss(0, .14, u)*ss(0, .14, 1-u)
    if seite in "vh":
        x = (u-.5)*W; s = -1 if seite == "v" else 1
        b = .035*math.sin(math.pi*u)*math.sin(math.pi*min(1, h*1.05))  # leicht gefüllt
        b -= .016*math.exp(-((z-.27)/.012)**2)*rand                    # Falz über dem Boden
        b += knick(u, h, 3 if seite == "v" else 9)*rand*ss(0, .12, h)
        if seite == "v": b += .03*ss(.75, 1, h)*math.sin(math.pi*u)     # Rand öffnet sich
        return Vector((x, s*(D/2+b), z))
    y = (u-.5)*D; s = 1 if seite == "r" else -1; v = 1-abs(2*u-1)
    tief = -.15*v**1.15*ss(.16, .62, h)                                # Seitenfalte
    tief += -.012*math.exp(-((z-.27-.42*(.5-abs(u-.5))*0)/.012)**2)*rand
    tief += .018*math.sin(math.pi*u)*(1-ss(.1, .4, h)) + knick(u, h, 17 if seite == "r" else 23)*rand*.8*ss(0, .12, h)
    return Vector((s*(W/2+tief), y, z))
def netz(name, seiten, mat):
    V, F = [], []
    nz = 150
    for seite in seiten:
        nu = 128 if seite in "vh" else 64; base = len(V)
        for k in range(nz+1):
            for i in range(nu+1):
                u = i/nu; z = H*k/nz
                if k == nz: z += (.011 if (i % 4) == 2 else 0 if i % 4 else -.011)  # Zackenschnitt
                V.append(flaeche(seite, u, z))
        vor = seite in "vr" if seite != "r" else True
        for k in range(nz):
            for i in range(nu):
                a = base+k*(nu+1)+i; q = (a, a+1, a+nu+2, a+nu+1)
                F.append(q if seite in "vr" else q[::-1])
    if "h" in seiten:
        b = len(V); V += [(-W/2, -D/2, .002), (W/2, -D/2, .002), (W/2, D/2, .002), (-W/2, D/2, .002)]; F.append((b, b+1, b+2, b+3))
    me = bpy.data.meshes.new(name); me.from_pydata(V, [], F); me.update()
    for p in me.polygons: p.use_smooth = True
    o = bpy.data.objects.new(name, me); S.collection.objects.link(o); me.materials.append(mat)
    m = o.modifiers.new("ecken", "WELD"); m.merge_threshold = .0004
    return o
def mat(name, farbe, rau=.62, bump=.35):
    m = bpy.data.materials.new(name); m.use_nodes = True; n, l = m.node_tree.nodes, m.node_tree.links; b = n["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*farbe, 1); b.inputs["Roughness"].default_value = rau
    b.inputs["Specular IOR Level"].default_value = .35
    if bump:
        c = n.new("ShaderNodeTexCoord"); a = n.new("ShaderNodeTexNoise"); a.inputs["Scale"].default_value = 9; a.inputs["Detail"].default_value = 5
        f = n.new("ShaderNodeTexNoise"); f.inputs["Scale"].default_value = 160
        b1 = n.new("ShaderNodeBump"); b1.inputs["Strength"].default_value = bump; b1.inputs["Distance"].default_value = .02
        b2 = n.new("ShaderNodeBump"); b2.inputs["Strength"].default_value = .16; b2.inputs["Distance"].default_value = .004
        for t in (a, f): l.new(c.outputs["Object"], t.inputs["Vector"])
        l.new(a.outputs[0], b1.inputs["Height"]); l.new(f.outputs[0], b2.inputs["Height"]); l.new(b1.outputs[0], b2.inputs["Normal"]); l.new(b2.outputs[0], b.inputs["Normal"])
    return m
lin = lambda c: tuple(((x/255+.055)/1.055)**2.4 for x in c)
papier = mat("papier", lin((243, 122, 30)))
vorn = netz("vorn", "vr", papier); hinten = netz("hinten", "hl", papier)

# Schild mit Logo, liegt auf der Vorderseite und folgt ihr
su, sz = (.13, .87), (.34, .84)
bw, bh = 1184, int(1184*((sz[1]-sz[0]))/((su[1]-su[0])*W))
sch = Image.new("RGB", (bw, bh), (255, 255, 255)); lo = Image.open(LOGO).convert("RGB").crop((95, 140, 415, 372)); lh = int(bh*.27); lo = lo.resize((int(lh*320/232), lh), Image.LANCZOS)
sch.paste(lo, ((bw-lo.width)//2, int(bh*.09))); al = Image.new("L", (bw, bh), 0); ImageDraw.Draw(al).rounded_rectangle((0, 0, bw-1, bh-1), 70, fill=255); sch.putalpha(al); sch.save(OUT+"/schild.png")
V, F, UV = [], [], []; n, m_ = 60, 44
for k in range(m_+1):
    for i in range(n+1):
        u = su[0]+(su[1]-su[0])*i/n; p = flaeche("v", u, sz[0]+(sz[1]-sz[0])*k/m_); p.y = p.y*.35+(-(D/2+.035*math.sin(math.pi*u)*math.sin(math.pi*min(1, p.z/H*1.05))+.024))*.65-.01; V.append(p)
for k in range(m_):
    for i in range(n): a = k*(n+1)+i; F.append((a, a+1, a+n+2, a+n+1))
me = bpy.data.meshes.new("schild"); me.from_pydata(V, [], F); uv = me.uv_layers.new()
for p in me.polygons:
    p.use_smooth = True
    for li in p.loop_indices: vi = me.loops[li].vertex_index; uv.data[li].uv = ((vi % (n+1))/n, (vi//(n+1))/m_)
schild = bpy.data.objects.new("schild", me); S.collection.objects.link(schild)
sm = mat("schild", (1, 1, 1), .45, 0); nt = sm.node_tree; t = nt.nodes.new("ShaderNodeTexImage"); t.image = bpy.data.images.load(OUT+"/schild.png")
nt.links.new(t.outputs[0], nt.nodes["Principled BSDF"].inputs["Base Color"]); nt.links.new(t.outputs[1], nt.nodes["Principled BSDF"].inputs["Alpha"]); me.materials.append(sm)

bpy.ops.mesh.primitive_plane_add(size=12); boden = bpy.context.object; boden.is_shadow_catcher = True
def licht(ort, ziel, groesse, watt, farbe=(1, 1, 1)):
    d = bpy.data.lights.new("l", "AREA"); d.size = groesse; d.energy = watt; d.color = farbe; o = bpy.data.objects.new("l", d); S.collection.objects.link(o)
    o.location = ort; o.rotation_euler = (Vector(ziel)-Vector(ort)).to_track_quat("-Z", "Y").to_euler()
licht((-3.4, -2.0, 3.0), (0, 0, .6), 1.1, 262, (1, .97, .93))
licht((3.4, -1.2, 1.8), (0, 0, .6), 2.2, 10, (.9, .95, 1))
licht((.6, 3, 3), (0, 0, .9), 1.5, 90)
S.world = bpy.data.worlds.new("w"); S.world.use_nodes = True; S.world.node_tree.nodes["Background"].inputs[0].default_value = (1, 1, 1, 1); S.world.node_tree.nodes["Background"].inputs[1].default_value = .36

cd = bpy.data.cameras.new("k"); cam = bpy.data.objects.new("k", cd); S.collection.objects.link(cam); S.camera = cam
gier, nick, weit = math.radians(27), math.radians(17), 6.2; ziel = Vector((0, 0, .6))
cam.location = ziel+Vector((math.sin(gier)*math.cos(nick), -math.cos(gier)*math.cos(nick), math.sin(nick)))*weit
cam.rotation_euler = (ziel-cam.location).to_track_quat("-Z", "Y").to_euler(); cd.lens = 122; cd.shift_y = .035; cd.shift_x = .03
r = S.render; r.engine = "CYCLES"; r.resolution_x = BR; r.resolution_y = int(BR*1.0); r.film_transparent = True; r.image_settings.file_format = "PNG"; r.image_settings.color_mode = "RGBA"
S.view_settings.view_transform = "Standard"; c = S.cycles; c.samples = SA; c.use_denoising = True; c.device = "CPU"; c.max_bounces = 8; c.diffuse_bounces = 2
def rendere(name, an, aus, schatten):
    for o in an: o.visible_camera = True
    for o in aus: o.visible_camera = False
    boden.hide_render = not schatten; r.filepath = f"{OUT}/{name}.png"; bpy.ops.render.render(write_still=True)
rendere("hinten", [hinten], [vorn, schild], True)
rendere("vorn", [vorn, schild], [hinten], False)
bpy.context.view_layer.update()
def bild(p): q = world_to_camera_view(S, cam, Vector(p)); return [round(q.x, 5), round(1-q.y, 5)]
def pk(u, z): i = round((u-su[0])/(su[1]-su[0])*n); k = round((z-sz[0])/(sz[1]-sz[0])*m_); return bild(V[k*(n+1)+i])
json.dump({"schild": [pk(su[0], sz[1]), pk(su[1], sz[1]), pk(su[1], sz[0]), pk(su[0], sz[0])],
  "rand": [bild((-W/2, -D/2, H)), bild((W/2, -D/2, H)), bild((W/2, D/2, H)), bild((-W/2, D/2, H))], "boden": [bild((-W/2, -D/2, 0)), bild((W/2, -D/2, 0)), bild((W/2, D/2, 0))]}, open(OUT+"/lage.json", "w"))
# Der Schatten läuft zum Bildrand hin aus, sonst sähe man eine Kante
import numpy as np
from PIL import ImageFilter
h = Image.open(OUT+"/hinten.png"); a = np.asarray(h).astype(float); v = np.asarray(Image.open(OUT+"/vorn.png"))[..., 3]
n_ = a.shape[0]; y, x = np.mgrid[0:n_, 0:a.shape[1]]/n_
f = 1
for r_, w_ in ((x, .16), (1-x, .24), (1-y, .1)): t_ = np.clip(r_/w_, 0, 1); f = f*t_*t_*(3-2*t_)
schatten = a[..., :3].sum(-1) < 12
a[..., 3] = np.where(schatten, a[..., 3]*f*.8, a[..., 3]); a[a[..., 3] < 3] = 0
Image.fromarray(a.astype("uint8")).save(OUT+"/hinten.png")
