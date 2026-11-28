import type {
  ModelRequest,
  ModelResponse,
  ModelStreamEvent,
} from "./model-types.ts";

export interface ModelProvider {
  readonly name: string;
  generate(request: ModelRequest): Promise<ModelResponse>;
  stream(request: ModelRequest): AsyncIterable<ModelStreamEvent>;
}
