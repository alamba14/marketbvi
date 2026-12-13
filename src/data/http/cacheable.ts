// Reads that depend only on the catalog (properties, vendors, products), the user and the arguments.
// The browser keeps their last answer and the server says "unchanged" when nothing moved.
export const catalogReads = new Set(["listProducts", "listVendors", "listProperties", "getProperty"]);
