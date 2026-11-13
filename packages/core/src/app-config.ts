import { Config, Context, Effect, Layer } from "effect";

export interface AppConfigValues {
  readonly appEnv: "development" | "test" | "production";
}

export class AppConfig extends Context.Service<AppConfig, AppConfigValues>()(
  "@triage-web/core/AppConfig"
) {
  static configLayer(input: AppConfigValues): Layer.Layer<AppConfig> {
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
