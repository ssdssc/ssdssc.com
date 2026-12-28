"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import styles from "./tshirt.module.css";

// how far it is turned, how close the camera is, and the height it looks at
const VIEWS = { Front: [0, 0, 0.4], Side: [-90, 0, 0.4], Back: [180, 0, 0.4], Collar: [0, 1, 0.58], Fabric: [38, 1.55, 0.53] } as const;
type View = keyof typeof VIEWS;
const rad = (deg: number) => (deg * Math.PI) / 180;

/** The Blender shirt (E:\ssdssc\tshirt). Drag to turn it. The picture stays if 3D cannot start.
 *  still: hold it in place, so the opening animation has the phone to itself. onSettled: it is drawn, or cannot be. */
export default function ShirtViewer({ still, onSettled }: { still: boolean; onSettled: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const goTo = useRef<(v: View) => void>(() => {});
  const held = useRef(still);
  const wake = useRef(() => {});
  const [ready, setReady] = useState(false);
  const [view, setView] = useState<View | null>("Front");
  const [close, setClose] = useState(false); // zoomed in: the bottom of the shirt is not shown

  useEffect(() => { held.current = still; if (!still) wake.current(); }, [still]);

  useEffect(() => {
    const el = box.current!;
    let stopped = false;
    let cleanUp = () => {};
    (async () => {
      const [THREE, { GLTFLoader }, { MeshoptDecoder }] = await Promise.all([
        import("three"), import("three/examples/jsm/loaders/GLTFLoader.js"), import("three/examples/jsm/libs/meshopt_decoder.module.js"),
      ]);
      const { scene: shirt } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync("/tshirt/shirt.glb");
      if (stopped) return;
      const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
      const sharp = renderer.capabilities.getMaxAnisotropy();
      const knit = await new THREE.TextureLoader().loadAsync("/tshirt/knit.webp");
      if (stopped) return renderer.dispose();
      knit.wrapS = knit.wrapT = THREE.RepeatWrapping;
      knit.anisotropy = sharp;
      shirt.updateMatrixWorld(true);
      shirt.traverse((o) => {
        const mesh = o as import("three").Mesh<import("three").BufferGeometry, import("three").MeshBasicMaterial>;
        const material = mesh.material;
        if (!material?.map) return;
        material.map.anisotropy = sharp;
        if (material.name !== "Front" && material.name !== "Back") return;
        if (!mesh.geometry.hasAttribute("normal")) mesh.geometry.computeVertexNormals();
        // The baby crocodile knit, the same as in E:\ssdssc\tshirt\knit.py. It is laid on from the front,
        // the side and the top, so the dimples never stretch where the cloth turns away.
        const place = mesh.matrixWorld.clone();
        material.onBeforeCompile = (shader) => {
          shader.uniforms.knit = { value: knit };
          shader.uniforms.place = { value: place };
          shader.vertexShader = "uniform mat4 place; varying vec3 vCloth; varying vec3 vFacing;\n" + shader.vertexShader.replace("#include <begin_vertex>",
            "#include <begin_vertex>\nvCloth = (place * vec4(position, 1.0)).xyz * 96.2; vFacing = mat3(place) * normal;");
          shader.fragmentShader = "uniform sampler2D knit; varying vec3 vCloth; varying vec3 vFacing;\n" + shader.fragmentShader.replace("#include <map_fragment>", `#include <map_fragment>
            vec3 side = pow(abs(normalize(vFacing)), vec3(12.0));
            side /= side.x + side.y + side.z;
            float dimple = texture2D(knit, vCloth.xy).r * side.z + texture2D(knit, vCloth.zy).r * side.x + texture2D(knit, vCloth.xz).r * side.y;
            float light = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
            float depth = mix(1.5, 0.5, clamp((light - 0.02) / 0.28, 0.0, 1.0));
            diffuseColor.rgb *= 1.0 + depth * (dimple - 0.5);`);
        };
      });
      const scene = new THREE.Scene();
      scene.add(shirt);
      const camera = new THREE.PerspectiveCamera(18.6, 1, 0.1, 10); // the same lens as in Blender
      const canvas = renderer.domElement;
      el.append(canvas);

      const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
      let angle = 0, aim = 0, zoom = 0, zoomAim = 0, height = 0.4, heightAim = 0.4, idle = !calm, visible = true, frame = 0, then = 0;
      let start = performance.now();
      const draw = (now: number) => {
        frame = 0;
        const dt = Math.min(0.05, (now - then) / 1000);
        then = now;
        if (idle) aim = 28 * Math.sin((now - start) / 2600); // turns gently until someone touches it
        const k = calm ? 1 : 1 - Math.exp(-dt * 8);
        angle += (aim - angle) * k;
        zoom += (zoomAim - zoom) * k;
        height += (heightAim - height) * k;
        shirt.rotation.y = rad(angle);
        camera.position.set(0, height + 0.02, 2.9 - 1.45 * zoom);
        camera.lookAt(0, height, 0);
        renderer.render(scene, camera);
        if (idle || Math.abs(aim - angle) + Math.abs(zoomAim - zoom) > 0.01) go();
      };
      const go = () => { if (!frame && visible && !held.current) frame = requestAnimationFrame(draw); };

      wake.current = () => { start = then = performance.now(); go(); };
      goTo.current = (v) => {
        idle = false;
        const [deg, close, look] = VIEWS[v];
        aim = deg + 360 * Math.round((angle - deg) / 360); // the short way round
        zoomAim = close;
        heightAim = look;
        go();
      };
      let grip: { x: number; aim: number } | null = null;
      const down = (e: PointerEvent) => { idle = false; aim = angle; grip = { x: e.clientX, aim }; canvas.setPointerCapture(e.pointerId); };
      const move = (e: PointerEvent) => { if (grip) { aim = grip.aim + (e.clientX - grip.x) * 0.55; setView(null); go(); } };
      const up = () => { grip = null; };
      canvas.addEventListener("pointerdown", down);
      canvas.addEventListener("pointermove", move);
      canvas.addEventListener("pointerup", up);
      canvas.addEventListener("pointercancel", up);

      const size = new ResizeObserver(() => {
        renderer.setSize(el.clientWidth, el.clientHeight);
        camera.aspect = el.clientWidth / el.clientHeight;
        camera.updateProjectionMatrix();
        renderer.render(scene, camera);
        go();
      });
      size.observe(el);
      const seen = new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) go(); });
      seen.observe(el);
      setReady(true);
      requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(onSettled, 150))); // drawn once by then
      cleanUp = () => { cancelAnimationFrame(frame); size.disconnect(); seen.disconnect(); renderer.dispose(); canvas.remove(); };
    })().catch((e) => { console.warn("3D view not available:", e); onSettled(); });
    return () => { stopped = true; cleanUp(); };
  }, [onSettled]);

  return (
    <div className={styles.viewer}>
      <div ref={box} className={styles.stage} data-ready={ready || undefined}>
        {/* A ring on the floor around the shirt. It is behind the shirt, so the shirt hides its back part. */}
        <svg className={styles.ring} data-hidden={close || undefined} viewBox="0 0 620 150" aria-hidden="true">
          <path d="M248 125.8A290 52 0 1 1 400 124.4L400 120.7A287.5 49 0 1 0 248 122.1Z" />
          <path d="M372 123 399 111.5V133.5Z" />
          <text x="311" y="134" textAnchor="middle">360°</text>
        </svg>
        <Image src="/tshirt/shirt-front.webp" alt="Black polo shirt with gold trims, the Science Society logo, the college crest and gold molecules on the front" fill priority unoptimized className={styles.poster} />
      </div>
      {ready && (
        <div className={styles.views} role="group" aria-label="View of the shirt">
          {(Object.keys(VIEWS) as View[]).map((v) => (
            <button key={v} type="button" aria-pressed={view === v} onClick={() => { setView(v); setClose(VIEWS[v][1] > 0); goTo.current(v); }}>{v}</button>
          ))}
        </div>
      )}
      <p className={styles.hint}>{ready ? "Drag the shirt to turn it" : "Loading the 3D shirt…"}</p>
    </div>
  );
}
