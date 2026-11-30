import { Readable } from "node:stream";
import { fileCategories, MAX_FILE_BYTES } from "@domos/agent/attachments";
import type { Bots } from "@domos/agent/bots";
import type { Computers } from "@domos/agent/computer/catalog";
import { conversationFiles, type Files } from "@domos/agent/files";
import { chatView } from "@domos/agent/view";
import { WorkError } from "@domos/agent/work";
import {
  BACKGROUND_CONTEXT,
  withAbortSignal,
} from "@earendil-works/chord/context";
import { FileError } from "@earendil-works/pi-durable/env";
import { ORPCError, os } from "@orpc/server";
import { z } from "zod";
import { botConversation, botTarget } from "./conversation.ts";

function projectError(error: unknown): never {
  if (error instanceof WorkError)
    throw new ORPCError(error.code, { message: error.message });
  if (error instanceof FileError) {
    if (error.code === "not_found")
      throw new ORPCError("NOT_FOUND", { message: "文件已不存在。" });
    if (error.code === "permission_denied")
      throw new ORPCError("FORBIDDEN", { message: "没有权限读取此文件。" });
    throw new ORPCError("BAD_REQUEST", { message: "无法读取项目文件。" });
  }
  throw error;
}

export function fileRouter(bots: Bots, files: Files, computers?: Computers) {
  async function discard(botId: number, id: string) {
    botId = await bots.owner(botId, BACKGROUND_CONTEXT);
    for (const session of await bots.sessionIds(botId, BACKGROUND_CONTEXT)) {
      const conversation = await botConversation(bots, session);
      const state = await conversation.viewState(BACKGROUND_CONTEXT);
      try {
        if (
          chatView(state.value).messages.some((message) =>
            message.attachments?.some((file) => file.id === id),
          )
        )
          return;
      } finally {
        state.dispose();
      }
    }
    await files.discard(botId, id);
  }
  return {
    projectChanges: os
      .input(
        botTarget.extend({
          paths: z.array(z.string().max(4096)).min(1).max(5000),
          scope: z.string().max(8192),
        }),
      )
      .handler(async function* ({ input, signal }) {
        await botConversation(bots, input.botId);
        try {
          yield* files.projectChanges(
            await bots.owner(input.botId, BACKGROUND_CONTEXT),
            input.paths,
            input.scope,
            signal,
          );
        } catch (error) {
          projectError(error);
        }
      }),
    projectList: os
      .input(
        botTarget.extend({
          path: z.string().max(4096).optional(),
          query: z.string().max(200).optional(),
          offset: z.number().int().min(0).max(5000).optional(),
          scope: z.string().max(8192).optional(),
        }),
      )
      .handler(async ({ input, signal }) => {
        await botConversation(bots, input.botId);
        return files
          .projectList(
            await bots.owner(input.botId, BACKGROUND_CONTEXT),
            input,
            signal
              ? withAbortSignal(signal, BACKGROUND_CONTEXT)
              : BACKGROUND_CONTEXT,
          )
          .catch(projectError);
      }),
    projectRead: os
      .input(
        botTarget.extend({
          path: z.string().min(1).max(4096),
          scope: z.string().max(8192),
        }),
      )
      .handler(async ({ input, signal }) => {
        await botConversation(bots, input.botId);
        return files
          .projectRead(
            await bots.owner(input.botId, BACKGROUND_CONTEXT),
            input.path,
            input.scope,
            signal
              ? withAbortSignal(signal, BACKGROUND_CONTEXT)
              : BACKGROUND_CONTEXT,
          )
          .catch(projectError);
      }),
    linkPreview: os
      .input(
        botTarget.extend({
          url: z
            .url()
            .max(4096)
            .refine((value) => {
              const url = new URL(value);
              return (
                url.protocol === "https:" && !url.username && !url.password
              );
            }),
        }),
      )
      .handler(async ({ input, signal }) => {
        await botConversation(bots, input.botId);
        return files.links.read(
          await bots.owner(input.botId, BACKGROUND_CONTEXT),
          input.url,
          signal,
        );
      }),
    list: os
      .input(
        botTarget.extend({
          query: z.string().max(200).default(""),
          category: z.enum(fileCategories).default("all"),
          offset: z.number().int().nonnegative().default(0),
          limit: z.number().int().min(1).max(100).default(50),
        }),
      )
      .handler(async ({ input, signal }) => {
        const conversation = await botConversation(bots, input.botId);
        return conversationFiles(
          conversation,
          input.query,
          input.offset,
          input.limit,
          signal
            ? withAbortSignal(signal, BACKGROUND_CONTEXT)
            : BACKGROUND_CONTEXT,
          input.category,
        );
      }),
    upload: os
      .input(
        botTarget.extend({
          file: z.file().max(MAX_FILE_BYTES),
          requestId: z.uuid().optional(),
        }),
      )
      .handler(async ({ input, signal }) => {
        await botConversation(bots, input.botId);
        const owner = await bots.owner(input.botId, BACKGROUND_CONTEXT);
        try {
          const upload = () =>
            files.exclusive(owner, async () => {
              signal?.throwIfAborted();
              const file = await files.uploadStream(
                owner,
                input.file.name,
                Readable.fromWeb(
                  input.file.stream() as import("node:stream/web").ReadableStream<Uint8Array>,
                ),
                signal
                  ? withAbortSignal(signal, BACKGROUND_CONTEXT)
                  : BACKGROUND_CONTEXT,
                input.requestId,
              );
              if (signal?.aborted) {
                await discard(input.botId, file.id);
                signal.throwIfAborted();
              }
              return file;
            });
          return await (computers
            ? computers.transfer(owner, upload, BACKGROUND_CONTEXT)
            : upload());
        } catch (error) {
          throw new ORPCError("BAD_REQUEST", {
            message:
              error instanceof WorkError
                ? error.message
                : `${input.file.name}：文件未送达工作电脑。请检查电脑连接后重试。`,
          });
        }
      }),
    discard: os
      .input(botTarget.extend({ id: z.string().regex(/^[a-f0-9]{64}$/) }))
      .handler(async ({ input }) => {
        await botConversation(bots, input.botId);
        const owner = await bots.owner(input.botId, BACKGROUND_CONTEXT);
        const cleanup = () =>
          files.exclusive(owner, () => discard(owner, input.id));
        await (computers
          ? computers.transfer(owner, cleanup, BACKGROUND_CONTEXT)
          : cleanup());
      }),
    download: os
      .input(botTarget.extend({ id: z.string().regex(/^[a-f0-9]{64}$/) }))
      .handler(async ({ input }) => {
        await botConversation(bots, input.botId);
        try {
          return await files.download(
            await bots.owner(input.botId, BACKGROUND_CONTEXT),
            input.id,
          );
        } catch {
          throw new ORPCError("NOT_FOUND");
        }
      }),
  };
}
