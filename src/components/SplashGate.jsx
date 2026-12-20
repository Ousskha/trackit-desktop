import { useEffect, useState } from "react";
import Splash from "@/components/Splash";

/** Shows the brand splash for the first moment of the session, like the original app. */
export default function SplashGate() {
  const [booting, setBooting] = useState(true);

  useEffect(() => {
    const timer = setTimeout(() => setBooting(false), 250);
    return () => clearTimeout(timer);
  }, []);

  if (!booting) return null;
  return <Splash />;
}