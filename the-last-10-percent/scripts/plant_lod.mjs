// Offline reduction of the static plant's four unskinned, tightly packed glTF meshes.
import {MeshoptSimplifier} from 'three/addons/libs/meshopt_simplifier.module.js'
import {readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'

const folder=process.argv[2], path=join(folder,'model.gltf')
const doc=JSON.parse(readFileSync(path,'utf8')),bin=join(folder,doc.buffers[0].uri)
const source=readFileSync(bin),chunks=[],views=[]
let offset=0
function read(id){
 const a=doc.accessors[id],v=doc.bufferViews[a.bufferView]
 if(v.byteStride||a.byteOffset)throw new Error('Unexpected interleaved plant mesh')
 const Type={5123:Uint16Array,5125:Uint32Array,5126:Float32Array}[a.componentType]
 return new Type(source.buffer,source.byteOffset+v.byteOffset,a.count*({SCALAR:1,VEC2:2,VEC3:3}[a.type]))
}
function write(id,data,width){
 const pad=(4-offset%4)%4
 chunks.push(Buffer.alloc(pad),Buffer.from(data.buffer,data.byteOffset,data.byteLength))
 const a=doc.accessors[id];a.count=data.length/width;a.bufferView=views.length
 views.push({buffer:0,byteOffset:offset+pad,byteLength:data.byteLength});offset+=pad+data.byteLength
}
await MeshoptSimplifier.ready
for(const mesh of doc.meshes)for(const p of mesh.primitives){
 const positions=read(p.attributes.POSITION),indices=new Uint32Array(read(p.indices))
 const [lod]=MeshoptSimplifier.simplify(indices,positions,3,Math.max(48,Math.floor(indices.length*.08/3)*3),.035,['Prune'])
 const [remap,count]=MeshoptSimplifier.compactMesh(lod)
 for(const id of Object.values(p.attributes)){
  const attr=read(id),width=attr.length/doc.accessors[id].count,out=new Float32Array(width*count)
  for(let v=0;v<remap.length;v++)if(remap[v]<count)out.set(attr.subarray(v*width,(v+1)*width),remap[v]*width)
  write(id,out,width)
 }
 write(p.indices,new Uint32Array(lod),1)
 Object.assign(doc.accessors[p.indices],{componentType:5125,min:[0],max:[count-1]})
}
doc.bufferViews=views;doc.buffers[0].byteLength=offset
writeFileSync(bin,Buffer.concat(chunks));writeFileSync(path,JSON.stringify(doc))
