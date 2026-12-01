import { useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/shared/api";
import TrainingPage from "./TrainingPage";

export default function AdminAthleteTrainingPage() {
  const { userId } = useParams<{ userId: string }>();
  const uid = Number(userId);

  const { data: athlete } = useQuery({
    queryKey: ["athlete-profile", uid],
    queryFn: async () => {
      const { data } = await api.get<{ data: { first_name: string; last_name: string } }>(
        `/athletes/${uid}`
      );
      return data.data;
    },
    enabled: !!uid,
  });

  const athleteName = athlete ? `${athlete.first_name} ${athlete.last_name}` : undefined;

  return <TrainingPage userId={uid} athleteName={athleteName} />;
}
