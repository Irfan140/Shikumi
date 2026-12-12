import type { Session } from "./models.ts";
import type { MessageRepository, SessionRepository } from "./repository.ts";

export class SessionManager {
  constructor(
    private sessions: SessionRepository,
    private messages: MessageRepository,
  ) {}

  create(workspaceRoot: string, workingDirectory: string): Promise<Session> {
    return this.sessions.create({ workspaceRoot, workingDirectory });
  }
  get(id: string) {
    return this.sessions.getById(id);
  }
  list(limit?: number, prefix?: string) {
    return this.sessions.list(limit, prefix);
  }
  rename(id: string, title: string): Promise<void> {
    return this.sessions.update(id, { title });
  }
}
