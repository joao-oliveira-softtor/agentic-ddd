// Serves the orders example over the Runtime MCP on 127.0.0.1, with a local token issuer. Used by the tests and the demo.
import 'reflect-metadata';
import { type INestApplication, Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AgenticHttpModule } from '@agentic-ddd/nestjs';
import { BunAdapter } from '@nestbun/platform';
import { AppModule } from '../src/app.module';
import { freePort, LOOPBACK, startLocalIssuer } from './local-issuer';

export async function startOrdersMcp(): Promise<{
  url: string;
  token: string;
  tokenWithoutPermission: string;
  stop(): Promise<void>;
}> {
  const issuer = await startLocalIssuer();
  let app: INestApplication | undefined;
  try {
    const port = await freePort();
    const url = `http://${LOOPBACK}:${port}/mcp`;
    @Module({
      imports: [
        AppModule,
        AgenticHttpModule.forRoot({
          issuer: issuer.issuer,
          resource: url,
          jwksUri: issuer.jwksUri,
          operatorAllowlist: ['order-operator'],
          useCaseTools: true,
        }),
      ],
    })
    class OrdersMcpModule {}
    app = await NestFactory.create(
      OrdersMcpModule,
      new BunAdapter({
        bodyLimit: '100kb',
        serve: { maxRequestBodySize: 102400, idleTimeout: 180 },
      }),
      { logger: false },
    );
    await app.listen(port, LOOPBACK);
    const started = app;
    return {
      url,
      // 10 minutes, the same as mcp:demo --keep-alive.
      token: await issuer.mint('operator:run:order-operator', url, '10m'),
      tokenWithoutPermission: await issuer.mint('domain:read', url, '10m'),
      stop: async () => {
        await started.close();
        await issuer.stop();
      },
    };
  } catch (error) {
    await app?.close();
    await issuer.stop();
    throw error;
  }
}

if (import.meta.main) {
  const server = await startOrdersMcp();
  console.log(
    JSON.stringify({
      url: server.url,
      token: server.token,
      tokenWithoutPermission: server.tokenWithoutPermission,
    }),
  );
  await new Promise<void>((done) => {
    process.once('SIGINT', done);
    process.once('SIGTERM', done);
  });
  await server.stop();
}
