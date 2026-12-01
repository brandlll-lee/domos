import { Euler, Matrix4, Vector3 } from "three";
import {
  configureSimulation,
  createSimulation,
  type Physics,
  placeHanging,
  stepSimulation,
} from "./lanyard-physics.ts";

const layout = { width: 1.6, height: 2.25, hangY: 1.165 };
const physics: Physics = {
  gravity: 22,
  hold: 140,
  stiffness: 1600,
  spring: 40,
  bandDamping: 30,
  linearDrag: 0.7,
  angularDrag: 1.3,
  air: 0.15,
  broadside: 0.5,
  spinAir: 0.03,
  nodeDrag: 2,
  nodeAir: 0.2,
  twist: 30,
  twistDamping: 3,
  grip: 40,
  gripDamping: 6,
  breeze: 0,
};
const placements = [
  { x: 0.075, top: 75 },
  { x: 0.17, top: 220 },
  { x: 0.83, top: 195 },
  { x: 0.925, top: 65 },
];
const scale = 90;

export function mountLanyards(container: HTMLDivElement) {
  const straps = container.querySelectorAll<SVGPathElement>(
    ".lanyard-straps path",
  );
  const entries = Array.from(
    container.querySelectorAll<HTMLDivElement>(".lanyard-poster"),
    (card, index) => ({
      card,
      strap: straps[index],
      placement: placements[index],
      sim: createSimulation(),
      phase: index * 13 + Math.random() * 8,
      angle: (index % 2 ? -1 : 1) * (0.18 + Math.random() * 0.2),
      physics: { ...physics, breeze: 1.2 + Math.random() * 0.6 },
      delay: index * 0.18,
      dropped: false,
    }),
  );
  let width = 0;
  let height = 0;
  let frame = 0;
  let previous = 0;
  let elapsed = 0;
  let visible = true;
  let grabbed: (typeof entries)[number] | undefined;
  const rotation = new Matrix4();
  const point = new Vector3();
  const screen = (node: Vector3) => ({
    x: width / 2 + node.x * scale,
    y: height / 2 - node.y * scale,
  });

  function render() {
    for (const { sim, card, strap } of entries) {
      const position = screen(sim.body.position);
      const matrix = rotation.makeRotationFromQuaternion(
        sim.body.quaternion,
      ).elements;
      // Physics uses upward Y; CSS uses downward Y on both matrix axes.
      matrix[1] = -matrix[1];
      matrix[4] = -matrix[4];
      matrix[6] = -matrix[6];
      matrix[9] = -matrix[9];
      card.style.transform = `translate3d(${position.x - 72}px,${position.y - 101.25}px,${sim.body.position.z * scale}px) matrix3d(${matrix.join(",")})`;
      const nodes = sim.nodes.map(screen);
      let path = `M${sim.anchor.x * scale + width / 2},${height / 2 - sim.anchor.y * scale}`;
      for (let i = 0; i < nodes.length - 1; i++) {
        const a = nodes[Math.max(0, i - 1)];
        const b = nodes[i];
        const c = nodes[i + 1];
        const d = nodes[Math.min(nodes.length - 1, i + 2)];
        if (!a || !b || !c || !d) continue;
        path += `C${b.x + (c.x - a.x) / 6},${b.y + (c.y - a.y) / 6} ${c.x - (d.x - b.x) / 6},${c.y - (d.y - b.y) / 6} ${c.x},${c.y}`;
      }
      strap?.setAttribute("d", path);
    }
  }

  function tick(now: number) {
    frame = 0;
    if (!visible || document.hidden) return;
    const dt = previous ? Math.min(1 / 30, (now - previous) / 1000) : 0;
    previous = now;
    elapsed += dt;
    for (const entry of entries) {
      if (elapsed < entry.delay) continue;
      if (!entry.dropped) {
        entry.dropped = true;
        entry.sim.body.angular.set(0, entry.angle * 2, -entry.angle * 3);
      }
      if (dt)
        stepSimulation(entry.sim, dt, entry.physics, elapsed + entry.phase);
    }
    render();
    container.dataset.animating = "true";
    frame = requestAnimationFrame(tick);
  }

  function start() {
    if (!frame && visible && !document.hidden) {
      previous = 0;
      frame = requestAnimationFrame(tick);
    }
  }

  const resize = () => {
    const first = !width;
    width = container.clientWidth;
    height = container.clientHeight;
    for (const { sim, placement, angle } of entries) {
      if (!placement) continue;
      const anchor = new Vector3(
        ((placement.x - 0.5) * width) / scale,
        height / (2 * scale) + 0.12,
        0,
      );
      const delta = anchor.clone().sub(sim.anchor);
      sim.anchor.copy(anchor);
      const length = (placement.top + 10) / scale;
      configureSimulation(sim, layout, length);
      if (first) {
        placeHanging(sim, layout);
        sim.body.position.y += length * 0.85 + layout.height;
        sim.body.quaternion.setFromEuler(new Euler(0.08, angle * 0.5, angle));
        point
          .copy(sim.body.hang)
          .applyQuaternion(sim.body.quaternion)
          .add(sim.body.position);
        sim.nodes.forEach((node, index) => {
          node.lerpVectors(anchor, point, index / 4);
        });
      } else {
        sim.body.position.add(delta);
        for (const node of sim.nodes) node.add(delta);
      }
    }
    render();
    container.dataset.mode = "animated";
    container.dataset.ready = "true";
    start();
  };
  const pointer = (event: PointerEvent, depth: number) => {
    const rect = container.getBoundingClientRect();
    return point.set(
      (event.clientX - rect.left - width / 2) / scale,
      (height / 2 - event.clientY + rect.top) / scale,
      depth,
    );
  };
  const down = (event: PointerEvent) => {
    if (event.button !== 0 || grabbed) return;
    const card =
      event.target instanceof Element
        ? event.target.closest(".lanyard-poster")
        : null;
    grabbed = entries.find((entry) => entry.card === card);
    if (!grabbed) return;
    const { body } = grabbed.sim;
    const hit = pointer(event, body.position.z);
    grabbed.sim.grab = {
      local: hit
        .clone()
        .sub(body.position)
        .applyQuaternion(body.quaternion.clone().invert()),
      rotation: body.quaternion.clone(),
      from: hit.clone(),
      target: hit.clone(),
    };
    container.dataset.dragging = "true";
    container.setPointerCapture(event.pointerId);
    event.preventDefault();
  };
  const move = (event: PointerEvent) => {
    const grab = grabbed?.sim.grab;
    if (grab) grab.target.copy(pointer(event, grab.target.z));
  };
  const up = (event: PointerEvent) => {
    if (!grabbed) return;
    grabbed.sim.grab = null;
    grabbed = undefined;
    container.dataset.dragging = "false";
    if (container.hasPointerCapture(event.pointerId))
      container.releasePointerCapture(event.pointerId);
  };
  const visibility = () => {
    if (document.hidden || !visible) {
      cancelAnimationFrame(frame);
      frame = 0;
      container.dataset.animating = "false";
    } else start();
  };
  const observer = new IntersectionObserver(([entry]) => {
    visible = Boolean(entry?.isIntersecting);
    visibility();
  });
  observer.observe(container);
  const size = new ResizeObserver(resize);
  size.observe(container);
  container.addEventListener("pointerdown", down);
  container.addEventListener("pointermove", move);
  container.addEventListener("pointerup", up);
  container.addEventListener("pointercancel", up);
  document.addEventListener("visibilitychange", visibility);
  resize();
  return () => {
    cancelAnimationFrame(frame);
    observer.disconnect();
    size.disconnect();
    container.removeEventListener("pointerdown", down);
    container.removeEventListener("pointermove", move);
    container.removeEventListener("pointerup", up);
    container.removeEventListener("pointercancel", up);
    document.removeEventListener("visibilitychange", visibility);
    for (const { card, strap } of entries) {
      card.style.removeProperty("transform");
      strap?.removeAttribute("d");
    }
  };
}
