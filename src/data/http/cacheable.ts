// Reads that depend only on the catalog (properties, vendors, products), the user and the arguments.
// The browser keeps their last answer and the server says "unchanged" when nothing moved.
export const catalogReads = new Set(["listProducts", "listVendors", "listProperties", "getProperty"]);

/** Calls that only read (the browser may keep their answer and share identical ones asked at the same moment). */
export const isRead = (method: string) => /^(list|get)/.test(method);
