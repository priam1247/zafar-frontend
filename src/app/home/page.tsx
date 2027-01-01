import type { Metadata } from "next";
import { HomeScreen } from "@/components/HomeScreen";
import { NewYearCelebration } from "@/components/NewYearCelebration";

export const metadata: Metadata = {
  title: "Home",
};

export default function HomePage() {
  return (
    <>
      <HomeScreen />
      <NewYearCelebration />
    </>
  );
}
