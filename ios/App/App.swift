// Desk Hologram for iPhone: the thread creature lives on your real table. Tap a table to place it. Poke it, pinch to hold, flick to throw, show an open palm to call it back.
import SwiftUI
import RealityKit
import ARKit
import Combine

@main struct DeskHologramApp: App { var body: some SwiftUI.Scene { WindowGroup { ContentView().ignoresSafeArea().statusBarHidden().persistentSystemOverlays(.hidden) } } }

struct ContentView: View {
    @State private var line = "Move the phone slowly over a table"
    var body: some View { ZStack(alignment: .bottom) { Stage(line: $line); if !line.isEmpty { Text(line).font(.callout.weight(.medium)).padding(.horizontal, 18).padding(.vertical, 11).background(.ultraThinMaterial, in: Capsule()).padding(.bottom, 44).transition(.opacity) } }.animation(.easeOut(duration: 0.3), value: line) }
}
struct Stage: UIViewRepresentable {
    @Binding var line: String
    func makeCoordinator() -> World { World { t in line = t } }
    func makeUIView(context: Context) -> ARView { context.coordinator.view }
    func updateUIView(_ v: ARView, context: Context) {}
}

@MainActor final class World: NSObject, ARSessionDelegate {
    let view = ARView(frame: .zero, cameraMode: .ar, automaticallyConfigureSession: false); private let tell: (String) -> Void, tracker = HandTracker(), root = AnchorEntity(world: .zero)
    private var threads: Threads?, glow = ModelEntity(), shade = ModelEntity(), sub: (any Cancellable)?
    private var pos = SIMD3<Float>.zero, vel = SIMD3<Float>.zero, home = SIMD3<Float>.zero, deskY: Float = 0, placed = false, hand: Hand?, trail: [(TimeInterval, SIMD3<Float>)] = [], holding = false, inside = false, quiet: Float = 0, callFor: Float = 0, lastTip = SIMD3<Float>.zero, tipV = SIMD3<Float>.zero, lastSeen: Float = 0, clock: Float = 0
    private let soft = UIImpactFeedbackGenerator(style: .soft), firm = UIImpactFeedbackGenerator(style: .rigid)

    init(_ tell: @escaping (String) -> Void) {
        self.tell = tell; super.init(); view.scene.addAnchor(root); view.session.delegate = self
        guard ARWorldTrackingConfiguration.isSupported else { tell("This phone cannot place things in the room"); return }
        let c = ARWorldTrackingConfiguration(); c.planeDetection = .horizontal; c.environmentTexturing = .automatic
        if ARWorldTrackingConfiguration.supportsFrameSemantics(.personSegmentationWithDepth) { c.frameSemantics.insert(.personSegmentationWithDepth) }   // hands pass in front of it and behind it
        if ARWorldTrackingConfiguration.supportsFrameSemantics(.smoothedSceneDepth) { c.frameSemantics.insert(.smoothedSceneDepth) }
        if ARWorldTrackingConfiguration.supportsSceneReconstruction(.mesh) { c.sceneReconstruction = .mesh; view.environment.sceneUnderstanding.options.insert(.occlusion) }   // it hides behind the mug
        view.renderOptions.insert(.disableMotionBlur); view.session.run(c)
        view.addGestureRecognizer(UITapGestureRecognizer(target: self, action: #selector(tap(_:)))); tracker.found = { [weak self] h in self?.saw(h) }
        Task { do { let t = try await Threads(); threads = t; root.addChild(t.entity); t.entity.isEnabled = false; try await addLight() } catch { tell("The hologram could not start: \(error.localizedDescription)") } }
        sub = view.scene.subscribe(to: SceneEvents.Update.self) { [weak self] e in MainActor.assumeIsolated { self?.step(Float(min(e.deltaTime, 1 / 20))) } }
        UIApplication.shared.isIdleTimerDisabled = true
    }
    private func disc(_ c: UIColor, power: Double) throws -> CGImage {
        let n = 256, g = CGContext(data: nil, width: n, height: n, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
        var s: [CGFloat] = [], cs: [CGColor] = []; for i in 0...16 { let x = Double(i) / 16; s.append(x); cs.append(c.withAlphaComponent(power * max(0, 1 / pow(1 + 6 * x * x, 1.5) - 0.054)).cgColor) }   // light from a ball just above a table
        g.drawRadialGradient(CGGradient(colorsSpace: nil, colors: cs as CFArray, locations: s)!, startCenter: .init(x: n / 2, y: n / 2), startRadius: 0, endCenter: .init(x: n / 2, y: n / 2), endRadius: CGFloat(n / 2), options: []); return g.makeImage()!
    }
    private func addLight() async throws {
        for (e, c, add, size) in [(glow, UIColor(red: 1, green: 0.45, blue: 0.62, alpha: 1), true, Float(0.8)), (shade, UIColor.black, false, Float(0.3))] {
            var d = UnlitMaterial.Program.Descriptor(); d.blendMode = add ? .add : .alpha; var m = UnlitMaterial(program: await .init(descriptor: d))
            m.color = .init(texture: .init(try await TextureResource(image: try disc(c, power: add ? 0.5 : 0.28), options: .init(semantic: .color)))); m.blending = .transparent(opacity: .init(floatLiteral: 1)); m.writesDepth = false
            e.model = .init(mesh: .generatePlane(width: size, depth: size), materials: [m]); e.isEnabled = false; root.addChild(e)
        }
    }
    @objc private func tap(_ g: UITapGestureRecognizer) {
        let p = g.location(in: view); guard let r = view.raycast(from: p, allowing: .existingPlaneGeometry, alignment: .horizontal).first ?? view.raycast(from: p, allowing: .estimatedPlane, alignment: .horizontal).first else { tell("No table there yet. Move the phone a little"); return }
        let t = r.worldTransform.columns.3; deskY = t.y; home = [t.x, t.y + 0.165, t.z]; if !placed { pos = home + [0, 0.12, 0] }; placed = true; vel = .zero; threads?.entity.isEnabled = true; glow.isEnabled = true; shade.isEnabled = true; soft.impactOccurred(); tell("Reach in and poke it")
    }
    nonisolated func session(_ s: ARSession, didUpdate frame: ARFrame) { MainActor.assumeIsolated { if placed { tracker.look(frame) } else if frame.anchors.contains(where: { $0 is ARPlaneAnchor }) { tell("Tap the table") } } }
    nonisolated func session(_ s: ARSession, cameraDidChangeTrackingState c: ARCamera) { MainActor.assumeIsolated { if case .limited(.insufficientFeatures) = c.trackingState { tell("Too dark or too plain. Point at something with detail") } } }
    nonisolated func session(_ s: ARSession, didFailWithError e: Error) { MainActor.assumeIsolated { tell((e as? ARError)?.code == .cameraUnauthorized ? "Allow the camera in Settings to begin" : e.localizedDescription) } }

    private func saw(_ h: Hand?) {
        guard let h else { return }; if let o = hand, h.time > o.time { let k = Float(h.time - o.time); if k < 0.2 { tipV = tipV * 0.4 + (h.index - o.index) / k * 0.6 } else { tipV = .zero } }
        hand = h; lastSeen = clock; let grip = (h.index + h.thumb) / 2; trail.append((h.time, grip)); trail.removeAll { h.time - $0.0 > 0.16 }
    }
    private func step(_ dt: Float) {
        clock += dt; guard placed, let th = threads else { return }; let cam = view.cameraTransform.translation, R = Threads.R, before = vel; let h = clock - lastSeen < 0.3 ? hand : nil; if h == nil && holding { letGo() }
        var tips: [SIMD4<Float>] = []; quiet += dt
        if let h {
            // the phone sees the finger a few hundredths of a second late, so lead it a little
            let tip = h.index + tipV * 0.05; for p in [tip, h.thumb, h.middle, h.ring] where simd_distance(p, pos) < R * 3 { tips.append(.init(p - pos, 0.009)) }
            let d = simd_distance(tip, pos) - R; if d < 0.15 { quiet = 0 }
            if !inside && d < 0.003 && !holding { inside = true; let into = max(0, simd_dot(tipV, simd_normalize(pos - tip))); th.kick(tip - pos, 0.5 + min(into, 2)); vel += simd_normalize(pos - tip) * min(into, 1.5) * 0.35; soft.impactOccurred(intensity: CGFloat(min(1, 0.4 + into))); tell("") } else if d > 0.012 { inside = false }
            let grip = (h.index + h.thumb) / 2
            if !holding && h.pinch > 0.74 && simd_distance(grip, pos) < R + 0.02 { holding = true; firm.impactOccurred(intensity: 0.7); tell("") } else if holding && h.pinch < 0.46 { letGo() }
            if holding { let goal = grip, a = (goal - pos) * 420 - vel * 34; vel += a * dt }
            callFor = h.open > 0.7 && simd_length(tipV) < 0.2 && simd_distance(h.palm, pos) > 0.35 ? callFor + dt : 0; if callFor > 0.5 { callFor = 0; home = h.palm + [0, 0.17, 0]; home.y = max(home.y, deskY + 0.165); firm.impactOccurred(intensity: 0.4); th.kick(.zero, 0.4) }
        }
        if !holding { let bob: SIMD3<Float> = [sin(clock * 0.9) * 0.004, sin(clock * 1.35) * 0.006, cos(clock * 0.7) * 0.004], far = simd_distance(pos, home), k: Float = far > 0.5 ? 6 : 26; vel += ((home + bob - pos) * k - vel * (far > 0.5 ? 2.2 : 5.5)) * dt }
        pos += vel * dt; if pos.y < deskY + R * 0.9 { pos.y = deskY + R * 0.9; if vel.y < -0.25 { th.kick([0, -R, 0], min(1.5, -vel.y)); soft.impactOccurred() }; vel.y = abs(vel.y) * 0.55 }
        th.entity.position = pos; th.update(dt, tips: tips, eye: cam - pos, acc: (vel - before) / max(dt, 1e-3) * 0.1, sleepy: simd_smoothstep(25, 60, quiet))
        let up = max(0.02, pos.y - deskY), g = min(1.6, 0.6 + up * 1.6); glow.position = [pos.x, deskY + 0.002, pos.z]; glow.scale = .init(repeating: g); glow.components.set(OpacityComponent(opacity: min(1, 0.165 / up) * (0.8 + 0.2 * th.length))); shade.position = [pos.x, deskY + 0.001, pos.z]; shade.scale = .init(repeating: 0.7 + up); shade.components.set(OpacityComponent(opacity: max(0, 1 - up * 2.2)))
    }
    private func letGo() { holding = false; soft.impactOccurred(intensity: 0.5); if let a = trail.first, let b = trail.last, b.0 - a.0 > 0.03 { let v = (b.1 - a.1) / Float(b.0 - a.0); if simd_length(v) > 0.6 { vel = v * 1.15; threads?.kick(.zero, 0.8) } } }
}
private func simd_smoothstep(_ a: Float, _ b: Float, _ x: Float) -> Float { let t = simd_clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t) }
