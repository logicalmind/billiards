import * as T from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { D, HEAD, FOOT, HALF_X, HALF_Y, R, add, dot, length, pockets, rails, scale, sub, unit, vec, type V2 } from '../table/geometry';
import { MAX_PREVIEW_IMPACTS, objectDirection, traceAim, traceAimPath, traceShotInteractions, type AimSegment } from '../physics/aim-guide';
import { atRest, type Ball } from '../physics/cloth';
import type { Shot } from '../physics/simulation';
import { ballMaterial, cueBallMaterial, numberTexture, shadowTexture, tableMaterials } from './materials';
import { ballStyles, type BallStyleId } from './ball-styles';
import { tableStyles, type TableStyleId } from './table-styles';

const wx = HALF_X + .152, wy = HALF_Y + .149;
const guideZ = 2 * R + .002; // Draw the aiming overlays above the cushions and pocket lips.
// Keep the visible dots off-center so even spin without translation reads from above.
const cueRestOrientation = new T.Quaternion().setFromUnitVectors(new T.Vector3(.43, .31, .85).normalize(), new T.Vector3(0, 0, 1));
type Guides = { length: number; collision: boolean; ricochet: boolean; allCollisions: boolean; minCollisionReach?: number };
function pathDots(segments: AimSegment[], spacing = .018) {
  const dots: V2[] = [];
  let next = 0;
  for (const { from, to } of segments) {
    const delta = sub(to, from), distance = length(delta);
    if (!distance) continue;
    for (; next < distance; next += spacing) dots.push(add(from, scale(delta, next / distance)));
    next -= distance; // Preserve even spacing through bends and across physics steps.
  }
  return dots;
}
function rectangle(w: number, h: number, corner = 0) {
  if (!corner) return new T.Shape([new T.Vector2(-w,-h), new T.Vector2(w,-h), new T.Vector2(w,h), new T.Vector2(-w,h)]);
  const shape = new T.Shape();
  shape.moveTo(-w + corner, -h);
  shape.lineTo(w - corner, -h).quadraticCurveTo(w, -h, w, -h + corner);
  shape.lineTo(w, h - corner).quadraticCurveTo(w, h, w - corner, h);
  shape.lineTo(-w + corner, h).quadraticCurveTo(-w, h, -w, h - corner);
  shape.lineTo(-w, -h + corner).quadraticCurveTo(-w, -h, -w + corner, -h);
  return shape;
}
function meshPlacer(parent: T.Object3D) {
  return <M extends T.Material>(g: T.BufferGeometry, material: M, x = 0, y = 0, z = 0) => {
    const mesh = new T.Mesh(g, material);
    mesh.position.set(x, -y, z); parent.add(mesh);
    return mesh;
  };
}
function mapUV(g: T.BufferGeometry, width: number, height: number) {
  const pos = g.getAttribute('position'), uv = g.getAttribute('uv');
  for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / width + .5, pos.getY(i) / height + .5);
  uv.needsUpdate = true;
}
export class TableScene {
  readonly canvas: HTMLCanvasElement;
  private renderer: T.WebGLRenderer;
  private scene = new T.Scene();
  private camera = new T.OrthographicCamera(-1, 1, 1, -1, .01, 30);
  private fullView = vec(1, 1);
  private viewCenter = vec();
  private zoom = 1;
  private cue = new T.Group();
  private viewportSize?: { width: number; height: number; pixelRatio: number };
  private resizePending = true;
  private guide = new T.Mesh(new T.BufferGeometry(), new T.MeshBasicMaterial({ color: '#e6ead2', transparent: true, opacity: .55, depthWrite: false }));
  private collisionArrow = new T.Group();
  private ricochetGuide = new T.InstancedMesh(new T.CircleGeometry(.0038, 12), new T.MeshBasicMaterial({ color: '#dbb986', opacity: .73, toneMapped: false, transparent: true, depthWrite: false }), 2048);
  private ricochetContact = new T.Mesh(new T.RingGeometry(.016, .019, 24), this.ricochetGuide.material);
  private objectGuides = new T.Mesh(new T.BufferGeometry(), new T.MeshBasicMaterial({ color: '#cbbaff', toneMapped: false, transparent: true, opacity: .7, depthWrite: false }));
  private impactMarkers = new T.InstancedMesh(new T.RingGeometry(.008, .014, 14), new T.MeshBasicMaterial({ color: '#f0e8ff', toneMapped: false }), MAX_PREVIEW_IMPACTS);
  private interactionKey = '';
  private arrowShaft!: T.Mesh;
  private arrowHead!: T.Mesh;
  private marker = new T.Mesh(new T.RingGeometry(R * 1.11, R * 1.24, 40), new T.MeshBasicMaterial({ transparent: true, opacity: .9 }));
  private preview = new T.Mesh(new T.SphereGeometry(R, 24, 16), new T.MeshPhysicalMaterial({ transparent: true, opacity: .78 }));
  private lastStill = '';
  private nodes: {
    mesh: T.Mesh<T.BufferGeometry, T.MeshPhysicalMaterial>;
    shadow: T.Mesh;
    label?: T.Mesh<T.BufferGeometry, T.MeshBasicMaterial>;
    rest: T.MeshPhysicalMaterial;
    spin: T.MeshPhysicalMaterial;
    ref?: Ball;
    drop?: number;
  }[] = [];
  private ballStyleId: BallStyleId;
  private table?: T.Group;
  private styleId?: TableStyleId;
  setStyle(id: TableStyleId) {
    if (this.styleId === id) return;
    const style = tableStyles[id], m = tableMaterials(style);
    const table = new T.Group(), put = meshPlacer(table);
    const cabinet = rectangle(wx, wy, style.corner);
    const body = new T.ExtrudeGeometry(cabinet, { depth: .04, bevelEnabled: true, bevelSize: .018, bevelThickness: .012, bevelSegments: 3, steps: 1 });
    put(body, m.trim, 0, 0, -.197);
    const railTop = rectangle(wx - .005, wy - .005, style.corner);
    railTop.holes.push(new T.Path().moveTo(-HALF_X - .008, -HALF_Y - .008).lineTo(-HALF_X - .008, HALF_Y + .008).lineTo(HALF_X + .008, HALF_Y + .008).lineTo(HALF_X + .008, -HALF_Y - .008).closePath());
    put(new T.ShapeGeometry(railTop), m.trim, 0, 0, -.004);
    // Turn the end panels so the grain follows the direction of each rail.
    for (const side of [-1, 1]) {
      put(new T.BoxGeometry(2 * (wx - .10), 2 * style.panel, .045), m.rail, 0, side * (wy - .062), .003);
      put(new T.BoxGeometry(2 * (wy - .10), 2 * style.panel, .045), m.rail, side * (wx - .063), 0, .003).rotation.z = Math.PI / 2;
    }
    const cloth = rectangle(HALF_X + .026, HALF_Y + .026);
    const clothGeo = new T.ShapeGeometry(cloth); mapUV(clothGeo, 2 * (HALF_X + .026), 2 * (HALF_Y + .026));
    put(clothGeo, m.cloth);
    for (const p of pockets) {
      put(new T.CircleGeometry(p.radius * 1.09, 48), m.hole, p.center.x, p.center.y, .032);
      put(new T.RingGeometry(p.radius * .90, p.radius * 1.12, 48), m.leather, p.center.x, p.center.y, .034);
      // Lip highlight and darker inset create readable depth in the directly overhead view.
      const ring = put(new T.RingGeometry(p.radius * .91, p.radius * .95, 48), m.lip, p.center.x, p.center.y, .035);
      ring.scale.setScalar(.98);
    }
    for (const rail of rails) {
      const mid = scale(add(rail.a, rail.b), .5), axis = unit(sub(rail.b, rail.a));
      let out = vec(-axis.y, axis.x);
      if (rail.jaw) {
        const p = pockets.reduce((a, b) => length(sub(a.center, mid)) < length(sub(b.center, mid)) ? a : b);
        if (dot(out, sub(p.center, mid)) > 0) out = scale(out, -1);
      } else if (dot(out, mid) < 0) out = scale(out, -1);
      const verts = [rail.a, rail.b, add(rail.b, scale(out, rail.jaw ? .023 : .056)), add(rail.a, scale(out, rail.jaw ? .023 : .056))];
      const shape = new T.Shape(verts.map(v => new T.Vector2(v.x, -v.y)));
      put(new T.ExtrudeGeometry(shape, { depth: .023, bevelEnabled: true, bevelSize: .005, bevelThickness: .008, bevelSegments: 2 }), m.cushion, 0, 0, .016);
    }
    const sight = (x: number, y: number, end: boolean) => {
      const shape = style.sightShape;
      const g = shape === 'dot' ? new T.CircleGeometry(.009, 16) : shape === 'bar' ? new T.PlaneGeometry(.027, .009) : new T.PlaneGeometry(.018, .018);
      put(g, m.sight, x, y, .028).rotation.z = shape === 'diamond' ? Math.PI / 4 : end ? Math.PI / 2 : 0;
    };
    for (const side of [-1, 1]) {
      for (const i of [-3, -2, -1, 1, 2, 3]) sight(i * HALF_X / 4, side * (wy - .047), false);
      for (const i of [-1, 0, 1]) sight(side * (wx - .047), i * HALF_Y / 2, true);
    }
    for (const point of [HEAD, FOOT]) put(new T.CircleGeometry(.009, 20), m.mark, point, 0, .002);
    put(new T.PlaneGeometry(.0025, 2 * HALF_Y - .02), m.string, HEAD, 0, .001);
    this.batchTable(table);
    if (this.table) {
      this.scene.remove(this.table);
      const materials = new Set<T.MeshStandardMaterial | T.MeshBasicMaterial>();
      for (const mesh of this.table.children as T.Mesh<T.BufferGeometry, T.MeshStandardMaterial | T.MeshBasicMaterial>[]) {
        mesh.geometry.dispose();
        materials.add(mesh.material);
      }
      for (const material of materials) { material.map?.dispose(); material.dispose(); }
    }
    this.scene.add(table);
    this.table = table;
    this.styleId = id;
    this.lastStill = '';
  }
  setBallStyle(id: BallStyleId) {
    if (id === this.ballStyleId) return;
    const style = ballStyles[id];
    // Swap only the object-ball finishes. Meshes, spin and the dotted cue ball stay put.
    for (let i = 1; i < this.nodes.length; i++) {
      const node = this.nodes[i], { rest, spin } = node;
      node.rest = ballMaterial(i, style);
      node.spin = ballMaterial(i, style, true);
      node.mesh.material = node.mesh.material === rest ? node.rest : node.spin;
      for (const material of [rest, spin]) { material.map?.dispose(); material.dispose(); }
      if (node.label) {
        node.label.material.map?.dispose();
        node.label.material.map = numberTexture(i, style);
      }
    }
    this.ballStyleId = id;
    this.lastStill = '';
  }
  constructor(private readonly holder: HTMLElement, style: TableStyleId = 'classic', ballStyle: BallStyleId = 'classic') {
    this.renderer = new T.WebGLRenderer({ antialias: true, alpha: true });
    this.canvas = this.renderer.domElement;
    this.canvas.setAttribute('aria-label', 'Pool table'); this.canvas.setAttribute('aria-hidden', 'true');
    holder.prepend(this.canvas);
    this.renderer.setClearColor(0, 0); this.renderer.toneMapping = T.ACESFilmicToneMapping; this.renderer.toneMappingExposure = 1.19;
    this.camera.position.set(0, 0, 6); this.camera.lookAt(0, 0, 0);
    const pmrem = new T.PMREMGenerator(this.renderer), room = new RoomEnvironment();
    this.scene.environment = pmrem.fromScene(room, .055).texture;
    this.scene.environmentIntensity = .68; room.dispose(); pmrem.dispose();
    const lamp = new T.DirectionalLight('#fff1d6', 2.25); lamp.position.set(-1.1, 1.8, 3.8); this.scene.add(lamp, new T.HemisphereLight('#fff6df', '#77675b', 1.1));
    this.setStyle(style);
    this.cue.position.z = R;
    const section = (color: string, from: number, to: number, r1: number, r2: number) => {
      // The overhead cue is a visual guide held above the rail, not part of the table geometry.
      const mesh = new T.Mesh(new T.CylinderGeometry(r1,r2,to-from,16), new T.MeshStandardMaterial({ color, roughness: .43, depthTest: false, depthWrite: false }));
      mesh.renderOrder = 10;
      mesh.rotation.z = -Math.PI / 2; mesh.position.x = -(from + to) / 2; this.cue.add(mesh);
    };
    section('#8cb1bd', 0, .005, .0058, .0058); section('#f1dfb8', .005, .029, .0058, .0063);
    section('#e2bb84', .029, .69, .0063, .0104); section('#6f311e', .69, .79, .0104, .012);
    section('#232825', .79, 1.12, .012, .015); section('#7a3921', 1.12, 1.38, .015, .016);
    section('#a88a50', 1.38, 1.391, .016, .016); section('#242421', 1.391, 1.42, .016, .017);
    // The shaft scales to the arrow length and the fixed-size head sits at the tip.
    const arrowMaterial = new T.MeshBasicMaterial({ color: '#8feadd', toneMapped: false });
    this.arrowShaft = new T.Mesh(new T.PlaneGeometry(1, .005), arrowMaterial);
    this.arrowHead = new T.Mesh(new T.ShapeGeometry(new T.Shape([
      new T.Vector2(-.032, -.013), new T.Vector2(0, 0), new T.Vector2(-.032, .013),
    ])), arrowMaterial);
    this.collisionArrow.add(this.arrowShaft, this.arrowHead);
    for (const overlay of [this.guide, this.ricochetGuide, this.ricochetContact, this.objectGuides, this.impactMarkers]) {
      overlay.position.z = guideZ;
      overlay.frustumCulled = false; // The dynamic paths are already bounded by the table.
      overlay.visible = false;
    }
    this.impactMarkers.position.z += .002;
    this.impactMarkers.instanceMatrix.setUsage(T.DynamicDrawUsage);
    this.ricochetGuide.instanceMatrix.setUsage(T.DynamicDrawUsage);
    // Keep the tan guide readable where it crosses the object-ball overlays.
    [this.ricochetGuide, this.ricochetContact].forEach((overlay, i) => {
      overlay.position.z = guideZ + .003;
      overlay.renderOrder = i + 1;
    });
    this.scene.add(this.cue, this.guide, this.ricochetGuide, this.ricochetContact, this.objectGuides, this.impactMarkers, this.collisionArrow, this.marker, this.preview);
    const sphere = new T.SphereGeometry(R, 32, 24), shade = new T.PlaneGeometry(.105, .096), sticker = new T.PlaneGeometry(D * .62, D * .62);
    const put = meshPlacer(this.scene), shadowMap = shadowTexture(), finish = ballStyles[ballStyle];
    this.ballStyleId = ballStyle;
    for (let id = 0; id <= 15; id++) {
      // Object balls can swap their printed number for the hover label. The cue
      // ball always uses the same dotted surface, including its placement preview.
      const rest = id === 0 ? cueBallMaterial() : ballMaterial(id, finish);
      const spin = id === 0 ? rest : ballMaterial(id, finish, true);
      if (id === 0) {
        this.preview.material.map = rest.map;
        this.preview.quaternion.copy(cueRestOrientation);
      }
      const mesh = put(sphere, rest);
      const shadow = put(shade, new T.MeshBasicMaterial({ map: shadowMap, transparent: true, depthWrite: false }), 0, 0, .0015);
      // Flat camera-facing sticker above the ball top; the fixed top-down camera
      // never needs it rotated, and tone mapping is off so digits stay crisp.
      const label = id ? put(sticker, new T.MeshBasicMaterial({ map: numberTexture(id, finish), transparent: true, depthWrite: false, toneMapped: false }), 0, 0, 2 * R + .003) : undefined;
      this.nodes.push({ mesh, shadow, label, rest, spin });
    }
    const observer = new ResizeObserver(() => { this.resizePending = true; });
    observer.observe(holder);
  }
  private batchTable(table: T.Group) {
    const groups = new Map<T.Material, T.Mesh[]>();
    for (const object of table.children) {
      if (!(object instanceof T.Mesh) || Array.isArray(object.material)) continue;
      const group = groups.get(object.material) ?? [];
      group.push(object); groups.set(object.material, group);
    }
    for (const [material, meshes] of groups) {
      if (meshes.length < 2) continue;
      const pieces = meshes.map(mesh => {
        mesh.updateMatrix();
        return (mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone()).applyMatrix4(mesh.matrix);
      });
      const merged = mergeGeometries(pieces);
      pieces.forEach(g => g.dispose());
      if (!merged) continue;
      for (const mesh of meshes) { table.remove(mesh); mesh.geometry.dispose(); }
      table.add(new T.Mesh(merged, material));
    }
  }
  private drawGuide(segments: AimSegment[], mesh = this.guide, halfWidth = .0015) {
    mesh.visible = segments.length > 0;
    if (!mesh.visible) return;
    const count = segments.length * 6;
    let positions = mesh.geometry.getAttribute('position');
    if (!positions || positions.count < count) {
      mesh.geometry.dispose();
      mesh.geometry = new T.BufferGeometry();
      const capacity = 2 ** Math.ceil(Math.log2(count));
      positions = new T.BufferAttribute(new Float32Array(capacity * 3), 3).setUsage(T.DynamicDrawUsage);
      mesh.geometry.setAttribute('position', positions);
    }
    // Batch the sampled trajectory into one thin ribbon mesh.
    segments.forEach(({ from, to }, i) => {
      const f = unit(sub(to, from)), x = -f.y * halfWidth, y = f.x * halfWidth;
      const j = i * 6;
      positions.setXYZ(j, from.x - x, -from.y + y, 0);
      positions.setXYZ(j + 1, from.x + x, -from.y - y, 0);
      positions.setXYZ(j + 2, to.x + x, -to.y - y, 0);
      positions.setXYZ(j + 3, from.x - x, -from.y + y, 0);
      positions.setXYZ(j + 4, to.x + x, -to.y - y, 0);
      positions.setXYZ(j + 5, to.x - x, -to.y + y, 0);
    });
    positions.needsUpdate = true;
    mesh.geometry.setDrawRange(0, count);
  }
  private placeMarkers(mesh: T.InstancedMesh, points: V2[]) {
    mesh.count = Math.min(points.length, mesh.instanceMatrix.count);
    mesh.visible = mesh.count > 0;
    if (!mesh.visible) return;
    const matrix = new T.Matrix4();
    for (let i = 0; i < mesh.count; i++) mesh.setMatrixAt(i, matrix.makeTranslation(points[i].x, -points[i].y, 0));
    mesh.instanceMatrix.clearUpdateRanges();
    mesh.instanceMatrix.addUpdateRange(0, mesh.count * 16);
    mesh.instanceMatrix.needsUpdate = true;
  }
  private drawInteractions(balls: Ball[], shot?: Shot, guides?: Guides) {
    if (!shot || !guides || !(guides.ricochet || guides.allCollisions)) {
      this.ricochetGuide.visible = this.ricochetContact.visible = false;
      this.objectGuides.visible = this.impactMarkers.visible = false;
      this.interactionKey = '';
      return;
    }
    // Hover and zoom changes can redraw the frame without changing the prediction.
    const key = JSON.stringify([balls.map(b => [b.id, b.p, b.pocket]), shot, guides.ricochet, guides.allCollisions]);
    if (key === this.interactionKey) return;
    this.interactionKey = key;
    const { cuePath, cueContact, objectPaths, impacts } = traceShotInteractions(balls, shot, guides.ricochet, guides.allCollisions);
    this.placeMarkers(this.ricochetGuide, pathDots(cuePath));
    this.ricochetContact.visible = cueContact !== undefined;
    if (cueContact) this.ricochetContact.position.set(cueContact.x, -cueContact.y, guideZ + .003);
    this.drawGuide([...objectPaths.values()].flat(), this.objectGuides, .0018);
    this.placeMarkers(this.impactMarkers, impacts);
  }
  private resize(holder: HTMLElement) {
    const width = Math.max(1, holder.clientWidth), height = Math.max(1, holder.clientHeight);
    const pixelRatio = Math.min(window.devicePixelRatio || 1, width < 620 ? 1.4 : 1.65);
    const previous = this.viewportSize;
    if (previous?.width === width && previous.height === height && previous.pixelRatio === pixelRatio) return;
    this.viewportSize = { width, height, pixelRatio };
    const ratio = width / height, viewX = Math.max(wx + .085, (wy + .071) * ratio);
    this.fullView = vec(viewX, viewX / ratio);
    this.updateView();
    this.renderer.setDrawingBufferSize(width, height, pixelRatio);
  }
  private updateView() {
    const half = scale(this.fullView, 1 / this.zoom), limit = sub(this.fullView, half);
    const x = T.MathUtils.clamp(this.viewCenter.x, -limit.x, limit.x);
    const y = T.MathUtils.clamp(this.viewCenter.y, -limit.y, limit.y);
    this.viewCenter = vec(x, y);
    Object.assign(this.camera, { left: x - half.x, right: x + half.x, top: -y + half.y, bottom: -y - half.y });
    this.camera.updateProjectionMatrix();
    this.lastStill = '';
  }
  wheelZoom(clientX: number, clientY: number, delta: number) {
    const next = T.MathUtils.clamp(this.zoom * Math.exp(-delta * .002), 1, 3);
    if (next === this.zoom) return this.zoom > 1;
    // Keep the table point under the cursor fixed, unless the view hits an edge.
    const anchor = this.world(clientX, clientY);
    this.viewCenter = add(anchor, scale(sub(this.viewCenter, anchor), this.zoom / next));
    this.zoom = next;
    this.updateView();
    return true;
  }
  get isZoomed() { return this.zoom > 1; }
  panBy(dx: number, dy: number) {
    if (!this.isZoomed || (!dx && !dy)) return;
    const { width, height } = this.canvas.getBoundingClientRect();
    if (!width || !height) return;
    // Move the camera opposite the drag so the table follows the pointer.
    this.viewCenter = sub(this.viewCenter, vec(
      dx * (this.camera.right - this.camera.left) / width,
      dy * (this.camera.top - this.camera.bottom) / height,
    ));
    this.updateView();
  }
  resetZoom() {
    if (this.zoom === 1) return;
    this.zoom = 1;
    this.viewCenter = vec();
    this.updateView();
  }
  world(clientX: number, clientY: number) {
    const rect = this.canvas.getBoundingClientRect();
    return vec(this.camera.left + (this.camera.right - this.camera.left) * (clientX - rect.left) / rect.width,
      -this.camera.top + (this.camera.top - this.camera.bottom) * (clientY - rect.top) / rect.height);
  }
  render(balls: Ball[], previous: Map<number, V2>, alpha: number, dt: number, shot?: Shot, pull = 0, guides?: Guides, placement?: { p: V2; valid: boolean }, animating = false, aimPoint?: V2) {
    // Changing the drawing buffer clears it. Resize here so the table is redrawn
    // before the browser can present an empty canvas between animation frames.
    if (this.resizePending) {
      this.resizePending = false;
      this.resize(this.holder);
    }
    const uprightId = aimPoint && balls.find(b => b.id !== 0 && b.pocket === undefined && length(sub(b.p, aimPoint)) <= R && atRest(b))?.id;
    const dropping = balls.some(b => b.pocket !== undefined && !(placement && b.id === 0) && (this.nodes[b.id].ref !== b || (this.nodes[b.id].drop ?? 0) < .24));
    if (!animating && !dropping) {
      const key = JSON.stringify([balls.map(b => [b.id, b.p, b.pocket]), shot, pull, guides, placement, uprightId]);
      if (this.lastStill === key) return;
      this.lastStill = key;
    } else this.lastStill = '';
    for (const n of this.nodes) { n.mesh.visible = n.shadow.visible = false; if (n.label) n.label.visible = false; }
    for (const b of balls) {
      const n = this.nodes[b.id];
      if (n.ref !== b) {
        n.ref = b; n.drop = undefined;
        if (b.id === 0) n.mesh.quaternion.copy(cueRestOrientation);
        else n.mesh.quaternion.identity();
      }
      if (placement && b.id === 0) continue;
      if (b.pocket !== undefined) {
        n.drop = (n.drop ?? 0) + dt;
        if (n.drop >= .24) continue;
        const f = n.drop / .24, p = add(b.p, scale(sub(pockets[b.pocket].center, b.p), f)), s = 1 - f * .62;
        n.mesh.visible = true; n.mesh.material = n.spin; n.mesh.position.set(p.x, -p.y, R - .073 * f * f); n.mesh.scale.setScalar(s);
        continue;
      }
      const before = previous.get(b.id) ?? b.p;
      const p = length(sub(before, b.p)) < .09 ? add(before, scale(sub(b.p, before), alpha)) : b.p;
      // Only the ball under the aiming crosshair gets an upright number.
      const upright = b.id === uprightId;
      n.mesh.visible = n.shadow.visible = true; n.mesh.scale.setScalar(1); n.mesh.material = upright ? n.rest : n.spin;
      n.mesh.position.set(p.x, -p.y, R); n.shadow.position.set(p.x + .008, -p.y - .009, .0015);
      if (n.label) { n.label.visible = upright; n.label.scale.setScalar(1); n.label.position.set(p.x, -p.y, 2 * R + .003); }
      const axis = new T.Vector3(-b.w.x, b.w.y, -b.w.z), omega = axis.length();
      if (omega > .001) n.mesh.rotateOnWorldAxis(axis.normalize(), omega * dt);
    }
    this.marker.visible = this.preview.visible = !!placement;
    if (placement) {
      this.marker.position.set(placement.p.x, -placement.p.y, .006);
      this.preview.position.set(placement.p.x, -placement.p.y, R);
      this.marker.material.color.set(placement.valid ? '#f9db9c' : '#ff8268');
    }
    this.cue.visible = !!shot;
    this.guide.visible = this.collisionArrow.visible = false;
    if (shot) {
      const f = vec(Math.cos(shot.angle), Math.sin(shot.angle)), side = vec(-f.y, f.x), p = balls[0].p;
      const back = Math.sqrt(1 - shot.offset.x ** 2 - shot.offset.y ** 2) * R;
      const tip = add(add(p, scale(side, R * shot.offset.x)), scale(f, -back - pull));
      this.cue.position.set(tip.x, -tip.y, R * (1 + shot.offset.y));
      // A small visual shaft lift clears the rail without adding vertical impulse.
      this.cue.rotation.set(0, .11, -shot.angle, 'ZYX');
      if (guides && (guides.length > 0 || guides.collision)) {
        const segments = guides.length > 0 ? traceAimPath(balls, shot, guides.length) : [];
        this.drawGuide(segments);
        if (guides.collision) {
          const { distance, target } = traceAim(balls, p, f);
          const direction = target && objectDirection(p, f, shot, distance, target);
          if (target && direction) {
            // Carry the aim length setting through the whole preview: the object
            // ball's line fills whatever the cue path did not use. With the aim
            // line hidden there is no total to complete, so keep the short stub.
            const drawn = segments.reduce((sum, { from, to }) => sum + length(sub(to, from)), 0);
            const reach = Math.max(guides.minCollisionReach ?? 0, guides.length > 0 ? guides.length - drawn : .2);
            if (reach >= .06) {
              const start = add(target.p, scale(direction, R * 1.14));
              const shaft = reach - .032;
              this.collisionArrow.visible = true;
              this.collisionArrow.position.set(start.x, -start.y, guideZ);
              this.collisionArrow.rotation.z = -Math.atan2(direction.y, direction.x);
              this.arrowShaft.scale.x = shaft; this.arrowShaft.position.x = shaft / 2;
              this.arrowHead.position.x = reach;
            }
          }
        }
      }
    }
    this.drawInteractions(balls, shot, guides);
    this.renderer.render(this.scene, this.camera);
  }
}
