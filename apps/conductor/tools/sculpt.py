"""Generate Lacquer's original triangle meshes. Only needed to change the models."""
from pathlib import Path
import numpy as np
from scipy.ndimage import map_coordinates
from skimage.measure import marching_cubes
from fast_simplification import simplify

# Object coordinates have Y up and face the viewer at positive Z.
resolution = 149
extent = 1.16
axis = np.linspace(-extent, extent, resolution, dtype=np.float32)
X, Y, Z = np.ix_(axis, axis, axis)
A = np.abs(X)
spacing = float(axis[1] - axis[0])


def egg(x, y, z, w, h, d, p=2):
    if p == 2:
        return (np.sqrt((x / w)**2 + (y / h)**2 + (z / d)**2) - 1) * min(w, h, d)
    return ((abs(x / w)**p + abs(y / h)**p + abs(z / d)**p)**(1 / p) - 1) * min(w, h, d)


def weld(a, b, k=.068):
    blend = np.maximum(0, k - np.abs(a-b))/k
    return np.minimum(a, b) - blend*blend*k*.25


def carve(a, b, k=.027):
    return -weld(-a, b, k)


def skull():
    # Cranium, temples, zygomatic arches and maxilla.
    d = egg(X, Y-.384, Z+.13, .742, .669, .810, 2.24)
    d = weld(d, egg(X, Y-.15, Z-.266, .626, .485, .427), .15)
    d = weld(d, egg(A-.35, Y-.278-.115*(A-.30), Z-.557, .319, .111, .155), .091)
    d = weld(d, egg(X, Y-.104, Z-.605, .128, .226, .151), .056)
    d = weld(d, egg(X, Y+.284, Z-.454, .396, .235, .282, 2.48))
    d = weld(d, egg(A-.535, Y+.116-.24*(A-.5), Z-.424, .178, .135, .245))
    d = weld(d, egg(A-.615, Y+.09, Z-.213, .082, .103, .34))
    d = weld(d, egg(A-.339, Y+.21-.70*(A-.34), Z-.466, .164, .146, .19),.074)
    # Sockets and their lower rims. The tilted brow is slightly heavier inboard.
    d = carve(d, egg(A-.335, Y-.090-.19*(A-.32), Z-.673, .232, .194, .347,2.38),.052)
    d = carve(d, egg(A-.064+.19*(Y+.214), Y+.149, Z-.754, .084, .143, .226),.021)
    d = carve(d, egg(X, Y+.086, Z-.739, .072, .132, .19),.019)
    d = carve(d, egg(X,Y+.584,Z-.661,.503,.163,.325,2.6),.015)
    # Mandible. Pull its sides back towards two hinged joints.
    jaw = egg(X,Y+.829,Z-.425+.64*X*X,.425,.193,.269,2.35)
    jaw = carve(jaw,egg(X,Y+.919,Z-.20,.338,.22,.33),.023)
    jaw = weld(jaw,egg(A-.468+.32*(Z-.19),Y+.723-.29*(.29-Z),Z-.155,.113,.132,.408),.058)
    jaw = weld(jaw,egg(A-.558,Y+.384,Z-.005+.19*(Y+.38),.102,.374,.134,2.42),.074)
    jaw = weld(jaw,egg(A-.535,Y+.038,Z+.055,.125,.095,.120))
    d = np.minimum(d,jaw)
    # Two distinct curved rows of teeth. Leave a fine seam between the incisors.
    for j in range(5):
        cx = [.053,.156,.25,.325,.392][j]
        width = [.049,.046,.043,.037,.036][j]
        zz = .709 - .94*cx*cx
        tooth = egg(A-cx,Y+.49-.18*cx*cx,Z-zz+1.6*cx*(A-cx),width,.087,.064,3.35)
        lower = egg(A-.96*cx,Y+.665-.23*cx*cx,Z-zz+.037+1.6*cx*(A-.96*cx),
                    width*.95,.072,.054,3.12)
        d = np.minimum(d,np.minimum(tooth,lower))
    return d


def heart():
    # A puffed jeweller's heart with a tapered bottom and a central cleft.
    a = X/0.79
    b = (Y+.164)/.824
    c = Z/.49
    r = a*a + b*b + c*c - 1
    return r*r*r - (a*a + .075*c*c)*b*b*b


def normalize(x):
    return x / np.maximum(1e-10,np.linalg.norm(x,axis=-1,keepdims=True))


def sculpture(field, count, is_skull):
    v, f, _, _ = marching_cubes(field,level=0,allow_degenerate=False)
    v, f = simplify(v*spacing-extent, f, target_count=count,agg=7.0)
    # The simplifier may remove a final pair of triangles together.
    if len(f)<count:
        f=np.vstack((f,np.repeat(f[:1],count-len(f),axis=0)))
    f=f[:count]
    tri = v[f]
    normals = np.cross(tri[:,1]-tri[:,0], tri[:,2]-tri[:,0])
    if (normals * tri.mean(axis=1)).sum()<0: normals *= -1
    smooth = np.zeros_like(v)
    for k in range(3): np.add.at(smooth, f[:,k], normalize(normals))
    smooth = normalize(smooth)
    ao = np.ones(len(v))
    # Approximate ambient occlusion by sampling the surrounding sculpture.
    if is_skull:
        for step, amt in [(.048,.22),(.11,.29),(.22,.32),(.435,.24)]:
            p = (v+step*smooth+extent)/spacing
            dist = map_coordinates(field,p.T,order=1,mode='constant',cval=1)
            ao -= amt * np.clip(1 - dist/step,0,1)
        x,y,z = v.T
        ao *= .16+.84*np.clip((z-.338)/.23 + np.maximum(0,abs(y-.067)-.14)*4.3,0,1)
        ao = np.maximum(ao,.018)
    # Mostly smooth cast metal, with small facets that catch the environment.
    k = .225 if is_skull else .46
    normal = normalize((1-k)*smooth[f]+k*normalize(normals)[:,None,:])
    return np.concatenate([tri,normal,ao[f,None], np.zeros((count,3,1))],axis=2)


def mirrorball():
    # Two triangles per mirror. Flat normals, spherical layout, paired UV corners.
    tiles=[]
    rng=np.random.default_rng(411)
    rows=56
    for j in range(rows):
        v=(j+.5)*np.pi/rows
        n=max(5,round(rows*2*np.sin(v)))
        for i in range(n):
            def pos(dx,dy):
                u=2*np.pi*(i+dx)/n
                a=(j+dy)*np.pi/rows
                return np.array([np.sin(u)*np.sin(a),np.cos(a),np.cos(u)*np.sin(a)])
            normal=normalize(pos(.5,.5)+rng.normal(0,.012,3))
            vertices=[[*pos(a,b)*.92,*normal,a,b] for a,b in [(0,0),(1,0),(1,1),(0,1)]]
            tiles.extend([[vertices[k] for k in indices] for indices in [(0,1,2),(0,2,3)]])
    return np.array(tiles)


def ordered(tri):
    # Sort the surfaces by azimuth and altitude to pair shards across shapes.
    p=tri[:,:,:3].mean(axis=1)
    theta=np.arctan2(p[:,0],p[:,2])
    return tri[np.lexsort((p[:,1],np.round(theta*10)))]


if __name__ == '__main__':
    out=Path(__file__).resolve().parents[1]/'assets'/'objects.bin'
    sphere=mirrorball()
    n=len(sphere)
    with out.open('wb') as stream:
        for name,mesh in [('Skull',sculpture(skull(),n,True)),('Mirror',sphere),
                          ('Heart',sculpture(heart(),n,False))]:
            assert np.isfinite(mesh).all() and np.abs(mesh).max()<1.25
            print(name,len(mesh),mesh[:,:,:3].min((0,1)),mesh[:,:,:3].max((0,1)))
            (ordered(mesh)*26000).round().astype('<i2').tofile(stream)
