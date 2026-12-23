"""points.py <job folder>   adds the solved 3D points to solve.json, in its own world (metres, x y z one after another), for src/video/anchor.js."""
import sys, json, os, numpy as np
from scipy.spatial.transform import Rotation as Ro
def world(job, S):
    """cams.npz keeps the points in the solver's first world; solve.json has y up and its own origin"""
    c = np.load(job + '/cams.npz'); f = S['frames'][0]; Ra = Ro.from_quat(f['quat']).as_matrix() @ np.diag([1., -1, -1]); X = c['X'] @ c['R'][0].T + c['t'][0]; return X @ Ra.T + np.array(f['pos'])
if __name__ == '__main__':
    p = sys.argv[1] + '/solve.json'; S = json.load(open(p))
    if S.get('frames') and os.path.exists(sys.argv[1] + '/cams.npz'): S['points'] = [round(float(v), 4) for v in world(sys.argv[1], S).ravel()]; json.dump(S, open(p + '.tmp', 'w')); os.replace(p + '.tmp', p)
