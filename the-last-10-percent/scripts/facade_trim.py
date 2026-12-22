"""Extract three reusable modules from Poly Haven's glTF sheet before shipping it."""
import json

MODULES = ('window_centered_double_01', 'window_centered_large_01', 'crown_standard_standard_01')

def compact(directory):
    path = directory/'model.gltf'
    doc = json.loads(path.read_text('utf8'))
    nodes = [node for node in doc['nodes'] if node['name'] in MODULES]
    assert len(nodes) == len(MODULES)
    meshes = [doc['meshes'][node['mesh']] for node in nodes]
    for index, node in enumerate(nodes):
        node['mesh'] = index
        node.pop('translation', None)
    doc.update(nodes=nodes, meshes=meshes, scenes=[{'nodes':list(range(len(nodes)))}], scene=0)
    primitives = [p for m in meshes for p in m['primitives']]
    used = sorted({a for p in primitives for a in [p['indices'], *p['attributes'].values()]})
    for p in primitives:
        p['indices'] = used.index(p['indices'])
        p['attributes'] = {key:used.index(a) for key,a in p['attributes'].items()}
    doc['accessors'] = [doc['accessors'][a] for a in used]
    views = sorted({a['bufferView'] for a in doc['accessors']})
    buffer_path = directory/doc['buffers'][0]['uri']
    raw = buffer_path.read_bytes()
    result = bytearray()
    doc['bufferViews'] = [doc['bufferViews'][i] for i in views]
    for v in doc['bufferViews']:
        result.extend(bytes((-len(result)) % 4))
        offset = v.get('byteOffset',0)
        v['byteOffset'] = len(result)
        result.extend(raw[offset:offset+v['byteLength']])
    for a in doc['accessors']:
        a['bufferView'] = views.index(a['bufferView'])
    doc['buffers'][0]['byteLength'] = len(result)
    buffer_path.write_bytes(result)
    path.write_text(json.dumps(doc,separators=(',',':')),'utf8')

