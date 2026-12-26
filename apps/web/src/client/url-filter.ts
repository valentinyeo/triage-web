export interface UrlFilters {
  readonly channel: string | null;
  readonly project: string | null;
}

const projectParam = "project";

const channelParam = "channel";

export const projectKey = (value: string): string => value.trim().toLowerCase();

export const channelKey = (value: string): string =>
  value.trim().replace(/^#/u, "").trim().toLowerCase();

const readParam = (params: URLSearchParams, name: string): string | null => {
  const value = params.get(name)?.trim() ?? "";

  return value === "" ? null : value;
};

const writeParam = (
  params: URLSearchParams,
  name: string,
  value: string | null
): void => {
  if (value === null || value === "") {
    params.delete(name);
  } else {
    params.set(name, value);
  }
};

export const readUrlFilters = (search: string): UrlFilters => {
  const params = new URLSearchParams(search);

  return {
    channel: readParam(params, channelParam),
    project: readParam(params, projectParam),
  };
};

export const writeUrlFilters = (
  currentHref: string,
  project: string | null,
  channel: string | null
): string => {
  const url = new URL(currentHref);

  writeParam(
    url.searchParams,
    projectParam,
    project === null ? null : projectKey(project)
  );
  writeParam(url.searchParams, channelParam, channel?.trim() ?? null);

  return url.href;
};
