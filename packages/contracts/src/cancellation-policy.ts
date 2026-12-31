import { z } from "zod";
import { CancellationPolicy } from "./enums.js";

/** The policies by name. What each gives back is `CANCELLATION_TERMS`, which loads no schema. */
export const cancellationPolicySchema = z.enum(CancellationPolicy);
