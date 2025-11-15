"use client";
import { ConvexProvider, ConvexReactClient } from "convex/react";
import { PropsWithChildren } from "react";


const convexUrl = process.env.NEXT_PUBLIC_CONVEX_URL;
if (!convexUrl) {
  throw new Error("NEXT_PUBLIC_CONVEX_URL is not set");
}
const convex = new ConvexReactClient(convexUrl);


export default function Providers({ children }: PropsWithChildren<{}>) {
  return (
    <ConvexProvider client={convex}>
      {children}
    </ConvexProvider>
  );
}
