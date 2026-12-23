// The hand in true depth: Vision finds the joints in the picture, ARKit's depth (LiDAR, or its own estimate for people) puts them in the room.
import ARKit
import Vision

struct Hand { var index = SIMD3<Float>.zero, thumb = SIMD3<Float>.zero, middle = SIMD3<Float>.zero, ring = SIMD3<Float>.zero, palm = SIMD3<Float>.zero; var pinch: Float = 0, open: Float = 0; var time: TimeInterval = 0 }

final class HandTracker {
    private let queue = DispatchQueue(label: "hand", qos: .userInteractive), request = VNDetectHumanHandPoseRequest()
    private var busy = false; var found: (Hand?) -> Void = { _ in }
    init() { request.maximumHandCount = 1 }

    func look(_ frame: ARFrame) {   // called on the main thread, once per frame; skips while the last one is still running
        guard !busy else { return }; busy = true
        let image = frame.capturedImage, depth = frame.smoothedSceneDepth?.depthMap ?? frame.sceneDepth?.depthMap ?? frame.estimatedDepthData
        let K = frame.camera.intrinsics, res = frame.camera.imageResolution, pose = frame.camera.transform, time = frame.timestamp
        queue.async { [self] in
            try? VNImageRequestHandler(cvPixelBuffer: image, orientation: .up).perform([request])
            let hand = request.results?.first.flatMap { Self.lift($0, depth, K, res, pose, time) }
            DispatchQueue.main.async { self.busy = false; self.found(hand) }
        }
    }

    private static func lift(_ o: VNHumanHandPoseObservation, _ depth: CVPixelBuffer?, _ K: simd_float3x3, _ res: CGSize, _ pose: simd_float4x4, _ time: TimeInterval) -> Hand? {
        guard let j = try? o.recognizedPoints(.all), let wrist = j[.wrist], let mcp = j[.middleMCP], wrist.confidence > 0.3, mcp.confidence > 0.3 else { return nil }
        func px(_ p: VNRecognizedPoint) -> SIMD2<Float> { [Float(p.location.x * res.width), Float((1 - p.location.y) * res.height)] }
        // no depth picture: a palm is about 9 cm from wrist to middle knuckle
        let bySize = 0.09 * K[0][0] / max(simd_distance(px(wrist), px(mcp)), 1)
        let palmZ = depth.flatMap { sample($0, px(mcp) / [Float(res.width), Float(res.height)]) } ?? bySize
        func world(_ n: VNHumanHandPoseObservation.JointName) -> SIMD3<Float>? {
            guard let p = j[n], p.confidence > 0.25 else { return nil }; let q = px(p)
            var z = depth.flatMap { sample($0, q / [Float(res.width), Float(res.height)]) } ?? palmZ
            if abs(z - palmZ) > 0.16 { z = palmZ }   // the depth picture missed the finger and saw the wall
            z += 0.007                                // the joint sits under the skin
            let c = SIMD4<Float>((q.x - K[2][0]) / K[0][0] * z, -(q.y - K[2][1]) / K[1][1] * z, -z, 1), w = pose * c
            return [w.x, w.y, w.z]
        }
        guard let index = world(.indexTip), let palm = world(.middleMCP), let root = world(.wrist) else { return nil }
        let thumb = world(.thumbTip) ?? index + [0, 0.08, 0], middle = world(.middleTip) ?? index, ring = world(.ringTip) ?? middle, size = max(simd_distance(palm, root), 0.06)
        let reach = (simd_distance(index, root) + simd_distance(middle, root) + simd_distance(ring, root)) / (3 * size)
        return Hand(index: index, thumb: thumb, middle: middle, ring: ring, palm: palm, pinch: 1 - simd_clamp((simd_distance(index, thumb) - 0.018) / 0.045, 0, 1), open: simd_clamp((reach - 1.25) / 0.5, 0, 1), time: time)
    }

    private static func sample(_ b: CVPixelBuffer, _ uv: SIMD2<Float>) -> Float? {   // the nearest solid reading in a 5 x 5 patch
        CVPixelBufferLockBaseAddress(b, .readOnly); defer { CVPixelBufferUnlockBaseAddress(b, .readOnly) }
        guard let base = CVPixelBufferGetBaseAddress(b) else { return nil }
        let w = CVPixelBufferGetWidth(b), h = CVPixelBufferGetHeight(b), row = CVPixelBufferGetBytesPerRow(b), x = Int(uv.x * Float(w)), y = Int(uv.y * Float(h)); var v: [Float] = []
        for dy in -2...2 { for dx in -2...2 where x + dx >= 0 && x + dx < w && y + dy >= 0 && y + dy < h {
            let z = base.advanced(by: (y + dy) * row).assumingMemoryBound(to: Float32.self)[x + dx]; if z.isFinite && z > 0.08 && z < 3 { v.append(z) } } }
        v.sort(); return v.isEmpty ? nil : v[v.count / 4]
    }
}
