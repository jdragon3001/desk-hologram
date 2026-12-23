// The thread creature's body: field lines strung between hubs that keep moving, drawn as camera-facing ribbons of light.
import RealityKit
import UIKit

struct Vertex { var p: SIMD3<Float> = .zero; var uv: SIMD2<Float> = .zero }

@MainActor final class Threads {
    static let R: Float = 0.11; let lines = 420, points = 26, entity = ModelEntity(); private let mesh: LowLevelMesh
    private struct Line { var dir: SIMD3<Float>, tint: Float, hub: Int, len: Float, stray: SIMD3<Float> }
    private var line: [Line] = [], off: [SIMD3<Float>], vel: [SIMD3<Float>], pts: [SIMD3<Float>]
    var hubs: [(p: SIMD3<Float>, v: SIMD3<Float>, to: SIMD3<Float>, w: Float)] = [], length: Float = 1, bright: Float = 1
    private var poseIn: Float = 0, pulse: Float = 0, ripple: [(p: SIMD3<Float>, t: Float, k: Float)] = []

    init() async throws {
        let n = lines * points; off = .init(repeating: .zero, count: n); vel = off; pts = off
        var d = LowLevelMesh.Descriptor(); d.vertexCapacity = n * 2; d.indexCapacity = lines * (points - 1) * 6
        d.vertexAttributes = [.init(semantic: .position, format: .float3, offset: 0), .init(semantic: .uv0, format: .float2, offset: MemoryLayout<Vertex>.offset(of: \.uv)!)]
        d.vertexLayouts = [.init(bufferIndex: 0, bufferStride: MemoryLayout<Vertex>.stride)]; d.indexType = .uint32; mesh = try LowLevelMesh(descriptor: d)
        mesh.withUnsafeMutableIndices { raw in let ix = raw.bindMemory(to: UInt32.self); var k = 0
            for l in 0..<lines { for i in 0..<(points - 1) { let a = UInt32((l * points + i) * 2); for v in [a, a + 1, a + 2, a + 1, a + 3, a + 2] { ix[k] = v; k += 1 } } } }
        mesh.parts.replaceAll([.init(indexOffset: 0, indexCount: d.indexCapacity, topology: .triangle, materialIndex: 0, bounds: .init(min: .init(repeating: -0.4), max: .init(repeating: 0.4)))])
        var pd = UnlitMaterial.Program.Descriptor(); pd.blendMode = .add; var m = UnlitMaterial(program: await .init(descriptor: pd))
        m.color = .init(texture: .init(try await TextureResource(image: Self.ramp(), options: .init(semantic: .color)))); m.blending = .transparent(opacity: .init(floatLiteral: 1)); m.faceCulling = .none; m.writesDepth = false
        entity.model = .init(mesh: try await MeshResource(from: mesh), materials: [m])
        for i in 0..<5 { hubs.append((Self.ball() * 0.6, .zero, Self.ball() * 0.7, i % 2 == 0 ? 1.4 : -0.9)) }
        for i in 0..<lines { line.append(.init(dir: simd_normalize(Self.ball()), tint: .random(in: 0...1), hub: i % 5, len: .random(in: 0.55...1.1), stray: Self.ball() * 0.06)) }
    }
    static func ball() -> SIMD3<Float> { while true { let p = SIMD3<Float>.random(in: -1...1); let l = simd_length(p); if l < 1 && l > 0.05 { return p } } }
    static func ramp() -> CGImage {   // across: the soft edge of a thread. down: pink to violet, dim to bright
        let w = 32, h = 64, c = CGContext(data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!, px = c.data!.bindMemory(to: UInt8.self, capacity: w * h * 4)
        for y in 0..<h { for x in 0..<w { let u = (Float(x) + 0.5) / Float(w) * 2 - 1, e = exp(-u * u * 5) * (1 - pow(abs(u), 6)), t = Float(y) / Float(h - 1), i = (y * w + x) * 4
            for (k, v) in [1.0 - 0.35 * t, 0.62 - 0.22 * t, 0.70 + 0.28 * t].enumerated() { px[i + k] = UInt8(max(0, min(255, v * e * 255))) }; px[i + 3] = UInt8(e * 255) } }
        return c.makeImage()!
    }
    func kick(_ at: SIMD3<Float>, _ k: Float) { ripple.append((at, 0, k)); if ripple.count > 5 { ripple.removeFirst() }; pulse = 1; for i in hubs.indices { let d = hubs[i].p - at / Self.R, l = simd_length(d) + 0.15; hubs[i].v += d / l * k * 2 / (0.35 + l) } }

    /// tips: fingertips in body space (metres), with radius. eye: the camera in body space. acc: how the body is being thrown about.
    func update(_ dt: Float, tips: [SIMD4<Float>], eye: SIMD3<Float>, acc: SIMD3<Float>, sleepy: Float) {
        poseIn -= dt * (1 - sleepy * 0.7); if poseIn < 0 { poseIn = .random(in: 1.2...3.4); for i in hubs.indices { hubs[i].to = Self.ball() * 0.85 } }
        pulse *= exp(-3.5 * dt); let want = (1 - 0.75 * pulse) * (1 - 0.25 * sleepy); length += (want - length) * (1 - exp(-9 * dt))
        for i in hubs.indices { var h = hubs[i]; var goal = h.to; if i == 0, let f = tips.first { let l = SIMD3(f.x, f.y, f.z) / Self.R; if simd_length(l) < 2.2 { goal = simd_normalize(l) * min(simd_length(l), 0.9) } }
            h.v += ((goal - h.p) * 9 - h.v * 4.2) * dt; h.p += h.v * dt; hubs[i] = h }
        for i in ripple.indices { ripple[i].t += dt }; ripple.removeAll { $0.t > 0.9 }
        let R = Self.R, H = hubs, L = length, rip = ripple, n = points, step = 1.5 / Float(points), damp = exp(-8 * dt), push = -acc * 0.35
        pts.withUnsafeMutableBufferPointer { P in off.withUnsafeMutableBufferPointer { O in vel.withUnsafeMutableBufferPointer { V in line.withUnsafeBufferPointer { ln in
            let p = UncheckedSendable(P), o = UncheckedSendable(O), v = UncheckedSendable(V), ls = UncheckedSendable(ln)
            DispatchQueue.concurrentPerform(iterations: 6) { job in for l in stride(from: job, to: ls.v.count, by: 6) {
                let q = ls.v[l]; var x = H[q.hub].p + q.dir * 0.05; let sign: Float = H[q.hub].w > 0 ? 1 : -1
                for i in 0..<n { let k = l * n + i
                    if i > 0 { var f = q.stray; for h in H { let d = x - h.p, r2 = simd_length_squared(d) + 0.02; f += d * (h.w / (r2 * sqrt(r2))) }; let m = simd_length(f); if m > 1e-4 { x += f / m * (sign * step * L * q.len) }; let r = simd_length(x); if r > 0.94 { x *= (0.94 + (r - 0.94) * 0.25) / r } }
                    let rest = x * R, s = Float(i) / Float(n - 1); var a = o.v[k] * -380 + push * (0.3 + s) * 10; let at = rest + o.v[k]
                    for t in tips { let d = at - SIMD3(t.x, t.y, t.z), g = simd_length(d), reach = t.w + 0.012; if g < reach { a += d / max(g, 1e-4) * (reach - g) * 9000 } }
                    for w in rip { let d = rest - w.p, g = simd_length(d), z = (g - w.t * 0.6) / 0.018; a += d / max(g, 1e-3) * (w.k * 60 * exp(-z * z) * (1 - w.t)) }
                    v.v[k] = (v.v[k] + a * dt) * damp; o.v[k] += v.v[k] * dt; let m = simd_length(o.v[k]); if m > 0.08 { o.v[k] *= 0.08 / m }; p.v[k] = rest + o.v[k] } } }
        } } } }
        let w0: Float = 0.00055 * (0.8 + 0.4 * bright)
        mesh.withUnsafeMutableBytes(bufferIndex: 0) { raw in let out = raw.bindMemory(to: Vertex.self)
            for l in 0..<lines { let tint = line[l].tint * 0.98 + 0.01; for i in 0..<n { let k = l * n + i, p = pts[k], a = pts[l * n + max(i - 1, 0)], b = pts[l * n + min(i + 1, n - 1)], s = Float(i) / Float(n - 1); var side = simd_cross(b - a, eye - p); let m = simd_length(side); side = m > 1e-9 ? side / m : [0, 1, 0]
                let w = w0 * (1 - 0.7 * s) * min(1, Float(i) + 0.4); out[k * 2] = .init(p: p + side * w, uv: [0.02, tint]); out[k * 2 + 1] = .init(p: p - side * w, uv: [0.98, tint]) } } }
    }
}
struct UncheckedSendable<T>: @unchecked Sendable { let v: T; init(_ v: T) { self.v = v } }
