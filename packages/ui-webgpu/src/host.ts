import type { Renderer } from "@effect/ui";
import type { DrawMesh, Geometry, Stage, FrameInput } from "@widmo/webgpu";
import { isFrameInput } from "@widmo/webgpu";
import { vocabulary } from "./vocabulary";

type Tag = "container" | "scene" | "mesh" | "pass" | "empty";
interface HostNode {
  readonly tag: Tag;
  readonly children: HostNode[];
  parent?: HostNode;
  vertices?: Geometry;
  stage?: Stage;
  frameInput?: FrameInput;
}

const node = (tag: Tag): HostNode => ({ tag, children: [] });

function detach(child: HostNode) {
  if (!child.parent) return;
  const siblings = child.parent.children;
  siblings.splice(siblings.indexOf(child), 1);
  delete child.parent;
}

function isGeometry(value: unknown): value is Geometry {
  return (
    Array.isArray(value) &&
    value.length % 3 === 0 &&
    value.every(
      (vertex) => Array.isArray(vertex) && vertex.length === 5 && vertex.every(Number.isFinite),
    )
  );
}

function emptyText(value: string) {
  if (value !== "") throw new Error("GPU elements cannot render text");
}

export function makeHost(
  present: (meshes: ReadonlyArray<DrawMesh>) => void,
  passes?: (stages: readonly Stage[], input?: FrameInput) => void,
) {
  const container = node("container");
  const host: Renderer.Host<HostNode> = {
    elements: [vocabulary.name],
    controlled: new Set(),
    runsMounts: false,
    createElement(tag) {
      if (tag !== "scene" && tag !== "mesh" && tag !== "pass")
        throw new Error(`Unknown GPU element ${tag}`);
      return node(tag);
    },
    createText(value) {
      emptyText(value);
      return node("empty");
    },
    setText(_, value) {
      emptyText(value);
    },
    setAttr(_, name) {
      throw new Error(`Unsupported GPU attribute ${name}`);
    },
    setProp(child, name, value) {
      if (child.tag === "scene" && name === "frameInput") {
        if (value === undefined) delete child.frameInput;
        else if (isFrameInput(value)) child.frameInput = value;
        else throw new Error("Invalid scene frame input");
        return;
      }
      if (child.tag === "pass" && name === "stage") {
        if (value === undefined) delete child.stage;
        else if (
          typeof value === "object" &&
          value !== null &&
          "code" in value &&
          typeof value.code === "string" &&
          "vertices" in value
        )
          child.stage = value as Stage;
        else throw new Error("Invalid GPU stage");
        return;
      }
      if (child.tag !== "mesh" || name !== "vertices")
        throw new Error(`Unsupported GPU property ${name}`);
      if (value === undefined) delete child.vertices;
      else if (isGeometry(value)) child.vertices = value;
      else throw new Error("Mesh vertices must be finite XY/RGB triangle triples");
    },
    setEvents(_, handlers) {
      if (Object.keys(handlers).length) throw new Error("GPU scene elements have no input events");
    },
    insertBefore(parent, child, ref) {
      if (child === ref) return;
      if (ref && ref.parent !== parent) throw new Error("Invalid insertion reference");
      if (parent.tag === "pass" || parent.tag === "mesh" || parent.tag === "empty")
        throw new Error("GPU leaf cannot have children");
      detach(child);
      parent.children.splice(ref ? parent.children.indexOf(ref) : parent.children.length, 0, child);
      child.parent = parent;
    },
    createContainer: () => node("container"),
    remove: detach,
    parentOf: (child) => child.parent,
    nextOf(child) {
      const siblings = child.parent?.children;
      return siblings?.[siblings.indexOf(child) + 1];
    },
    commit() {
      const meshes: DrawMesh[] = [];
      const stages: Stage[] = [];
      let input: FrameInput | undefined;
      function visit(child: HostNode) {
        if (child.frameInput) {
          if (input) throw new Error("Only one frame input is supported per session");
          input = child.frameInput;
        }
        if (child.stage) stages.push(child.stage);
        if (child.vertices?.length) meshes.push({ id: child, vertices: child.vertices });
        child.children.forEach(visit);
      }
      visit(container);
      present(meshes);
      passes?.(stages, input);
    },
    unmounting() {
      present([]);
      passes?.([]);
    },
  };
  return { host, container };
}
