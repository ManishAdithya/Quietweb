declare module 'virtual:tracker-sample' {
  const data: {
    domains: [domain: string, category: string][];
    sampleOrgs: number;
    domainCount: number;
    entityCount: number;
    version: string;
  };
  export default data;
}
