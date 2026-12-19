import { getRouteApi } from "@tanstack/react-router";
import type { RefCatalog, RefOption } from "@/server/session.fns";

const rootApi = getRouteApi("__root__");

/** Reference catalog loaded once by the root route. */
export const useRefs = () => {
  const { refs } = rootApi.useLoaderData();
  return {
    refs,
    label: (domain: string, code: string | null | undefined) =>
      labelOf(refs, domain, code),
    options: (domain: string, parentCode?: string | null) =>
      activeOptions(refs, domain, parentCode),
  };
};

export const labelOf = (
  refs: RefCatalog,
  domain: string,
  code: string | null | undefined
) => {
  if (!code) {
    return "Not set";
  }
  return refs[domain]?.find((v) => v.code === code)?.label ?? code;
};

export const activeOptions = (
  refs: RefCatalog,
  domain: string,
  parentCode?: string | null
): RefOption[] =>
  (refs[domain] ?? []).filter(
    (v) =>
      v.isActive &&
      (parentCode === undefined ||
        parentCode === null ||
        v.parentCode === parentCode)
  );

/** City options grouped by province for an <optgroup> dropdown. */
export const cityGroups = (refs: RefCatalog) =>
  activeOptions(refs, "PROVINCE").map((province) => ({
    province,
    cities: activeOptions(refs, "CITY", province.code),
  }));
