import { Config, Context, Effect, Layer } from "effect";

export interface AppConfigShape {
  readonly appEnv: "development" | "test" | "production";
}

export class AppConfig extends Context.Service<AppConfig, AppConfigShape>()(
  "@triage-web/core/AppConfig"
) {
  static configLayer(input: AppConfigShape): Layer.Layer<AppConfig> {
    return Layer.succeed(this, input);
  }

  static get layer(): Layer.Layer<AppConfig, Config.ConfigError> {
    return Layer.effect(
      this,
      Effect.gen(function* makeAppConfig() {
        const appEnv = yield* Config.Literals(
          ["development", "test", "production"],
          "APP_ENV"
        ).pipe(Config.withDefault("development"));

        return { appEnv };
      })
    );
  }
}
