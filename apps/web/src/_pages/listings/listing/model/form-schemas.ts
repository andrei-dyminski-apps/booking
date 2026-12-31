/**
 * What the two forms of the page check their boxes with, in a module the browser loads when
 * the focus enters one of them (`deferSchema`): the schemas bring zod, and a visitor who only
 * reads the listing checks nothing.
 */
export {
  createBookingSchemaIn,
  startConversationSchema,
} from "@repo/contracts";
