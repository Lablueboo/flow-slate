function environmentUrl(environmentId: string) {
  return `https://make.powerautomate.com/environments/${encodeURIComponent(environmentId)}`;
}

export function environmentFlowsUrl(environmentId: string) {
  return `${environmentUrl(environmentId)}/flows`;
}

export function flowPortalUrl(
  environmentId: string,
  flowId: string,
  options?: { shared?: boolean | undefined },
): string {
  if (flowId.startsWith('flowrp~')) {
    const id = encodeURIComponent(flowId.slice(7));
    return options?.shared
      ? `${environmentFlowsUrl(environmentId)}/shared/${id}/details`
      : `${environmentFlowsUrl(environmentId)}/${id}/details`;
  }
  return `${environmentUrl(environmentId)}/solutions/~preferred/flows/${encodeURIComponent(flowId)}/details`;
}
