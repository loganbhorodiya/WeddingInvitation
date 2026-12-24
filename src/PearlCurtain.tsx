import { useEffect, useRef } from 'react';
import { Application, Container, Graphics, Sprite } from 'pixi.js';
import gsap from 'gsap';

type Point = { x: number; y: number; oldX: number; oldY: number; anchorX: number; sprite: Sprite };
type Strand = { points: Point[]; spacing: number; side: -1 | 1 };
type Touch = { x: number; y: number; lastX: number; lastY: number; vx: number; vy: number };

export default function PearlCurtain({ open, reducedMotion, onInteract }: { open: boolean; reducedMotion: boolean; onInteract?: () => void }) {
  const host = useRef<HTMLDivElement>(null);
  const interactCallback = useRef(onInteract);
  interactCallback.current = onInteract;
  const controller = useRef<{ setOpen: (value: boolean) => void } | null>(null);
  useEffect(() => { controller.current?.setOpen(open); }, [open]);

  useEffect(() => {
    const element = host.current;
    if (!element) return;
    let disposed = false;
    let app: Application | null = null;
    let resizeObserver: ResizeObserver | null = null;
    const touches = new Map<number, Touch>();
    const strands: Strand[] = [];
    const curtainOffset = { value: open ? 1 : 0 };
    const leftLayer = new Container();
    const rightLayer = new Container();
    let width = 0;
    let height = 0;
    let pearlTexture: ReturnType<Application['renderer']['generateTexture']> | null = null;

    const position = (event: PointerEvent) => {
      const rect = element.getBoundingClientRect();
      return { x: event.clientX - rect.left, y: event.clientY - rect.top };
    };
    const down = (event: PointerEvent) => {
      if (curtainOffset.value > .8) return;
      interactCallback.current?.();
      const p = position(event);
      touches.set(event.pointerId, { ...p, lastX: p.x, lastY: p.y, vx: 0, vy: 0 });
      element.setPointerCapture(event.pointerId);
    };
    const move = (event: PointerEvent) => {
      const touch = touches.get(event.pointerId);
      if (!touch) return;
      const p = position(event);
      touch.vx = Math.max(-55, Math.min(55, p.x - touch.x));
      touch.vy = Math.max(-35, Math.min(35, p.y - touch.y));
      touch.lastX = touch.x; touch.lastY = touch.y;
      touch.x = p.x; touch.y = p.y;
    };
    const up = (event: PointerEvent) => touches.delete(event.pointerId);
    element.addEventListener('pointerdown', down);
    element.addEventListener('pointermove', move);
    element.addEventListener('pointerup', up);
    element.addEventListener('pointercancel', up);

    async function start() {
      let instance = new Application();
      try {
        await instance.init({ resizeTo: element!, backgroundAlpha: 0, antialias: false, resolution: Math.min(devicePixelRatio || 1, 2), preference: 'webgl' });
      } catch {
        instance = new Application();
        await instance.init({ resizeTo: element!, backgroundAlpha: 0, antialias: false, resolution: 1, preference: 'canvas' });
      }
      if (disposed) { instance.destroy(true); return; }
      app = instance;
      element!.appendChild(instance.canvas);
      instance.stage.addChild(leftLayer, rightLayer);
      const pearl = new Graphics().circle(6, 6, 5).fill(0xfff9e8).circle(4.2, 3.7, 1.7).fill(0xffffff).circle(8, 8, 1.4).fill(0xb6b7a2);
      pearlTexture = instance.renderer.generateTexture(pearl);
      pearl.destroy();

      function build() {
        width = element!.clientWidth; height = element!.clientHeight;
        leftLayer.removeChildren().forEach(child => child.destroy());
        rightLayer.removeChildren().forEach(child => child.destroy());
        strands.length = 0;
        const lowEnd = width < 380 || navigator.hardwareConcurrency <= 4;
        const count = lowEnd ? 74 : 112;
        const spacingX = width / count;
        const link = lowEnd ? 13 : 11;
        for (let i = 0; i < count; i++) {
          const x = (i + .5) * spacingX;
          const side: -1 | 1 = x < width / 2 ? -1 : 1;
          const layer = side === -1 ? leftLayer : rightLayer;
          const depth = i % 3;
          const length = height * (.88 + ((i * 17) % 12) / 100);
          const nodes: Point[] = [];
          for (let y = 0, j = 0; y < length; y += link, j++) {
            const sprite = new Sprite(pearlTexture!);
            sprite.anchor.set(.5);
            sprite.scale.set(depth === 0 ? .38 : depth === 1 ? .29 : .22);
            sprite.alpha = depth === 0 ? .95 : depth === 1 ? .72 : .54;
            sprite.x = x; sprite.y = y;
            layer.addChild(sprite);
            nodes.push({ x, y, oldX: x, oldY: y, anchorX: x, sprite });
          }
          strands.push({ points: nodes, spacing: link, side });
        }
      }
      build();
      resizeObserver = new ResizeObserver(() => {
        if (Math.abs(element!.clientWidth - width) > 8 || Math.abs(element!.clientHeight - height) > 8) build();
      });
      resizeObserver.observe(element!);
      controller.current = { setOpen(value) {
        gsap.to(curtainOffset, { value: value ? 1 : 0, duration: reducedMotion ? .01 : 1.65, ease: 'power3.inOut' });
      } };
      instance.ticker.add(() => {
        for (const strand of strands) {
          const nodes = strand.points;
          for (let i = 1; i < nodes.length; i++) {
            const node = nodes[i];
            const vx = (node.x - node.oldX) * .975;
            const vy = (node.y - node.oldY) * .975;
            node.oldX = node.x; node.oldY = node.y;
            node.x += vx; node.y += vy + .13;
            for (const touch of touches.values()) {
              const dx = node.x - touch.x;
              const dy = node.y - touch.y;
              const distance = Math.hypot(dx, dy);
              if (distance < 78 && distance > .01) {
                const falloff = (1 - distance / 78) ** 2;
                node.x += dx / distance * falloff * 7 + touch.vx * falloff * 1.3;
                node.y += dy / distance * falloff * 3 + touch.vy * falloff * .55;
              }
            }
          }
          for (let pass = 0; pass < 4; pass++) {
            nodes[0].x = nodes[0].anchorX; nodes[0].y = 0;
            for (let i = 1; i < nodes.length; i++) {
              const a = nodes[i - 1], b = nodes[i];
              const dx = b.x - a.x, dy = b.y - a.y;
              const distance = Math.hypot(dx, dy) || 1;
              const correction = (distance - strand.spacing) / distance;
              if (i === 1) { b.x -= dx * correction; b.y -= dy * correction; }
              else { a.x += dx * correction * .5; a.y += dy * correction * .5; b.x -= dx * correction * .5; b.y -= dy * correction * .5; }
            }
          }
          for (let i = 0; i < nodes.length; i++) {
            const bead = nodes[i];
            bead.sprite.x = bead.x + strand.side * curtainOffset.value * (width * .62 + i * .14);
            bead.sprite.y = bead.y;
            if ((i * 17 + Math.round(bead.anchorX)) % 79 === 0) bead.sprite.alpha = .65 + .3 * Math.sin(performance.now() / 580 + i);
          }
        }
      });
    }
    void start();
    return () => {
      disposed = true;
      controller.current = null;
      resizeObserver?.disconnect();
      gsap.killTweensOf(curtainOffset);
      element.removeEventListener('pointerdown', down); element.removeEventListener('pointermove', move);
      element.removeEventListener('pointerup', up); element.removeEventListener('pointercancel', up);
      app?.destroy(true, { children: true });
    };
  }, [reducedMotion]);
  return <div className={`pearl-canvas ${open ? 'is-open' : ''}`} ref={host} aria-label="Interactive pearl curtain" />;
}
