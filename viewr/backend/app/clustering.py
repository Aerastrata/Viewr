"""Multi-interest taste modelling (PinnerSage-lite).

A single averaged taste vector collapses unrelated interests — watch Linux
tutorials and cooking videos and the mean lands in empty space between them,
recommending neither. Instead we cluster a profile's recent watch embeddings
into coherent interest groups (agglomerative hierarchical clustering, in the
spirit of Pinterest's PinnerSage) and represent the profile with one centroid
per cluster. Retrieval then runs per interest and the results are interleaved.
"""
import numpy as np
from scipy.cluster.hierarchy import fcluster, linkage

from . import config

# Cosine distance (1 - cosine_sim) at which to cut the dendrogram lives in
# config.CLUSTER_DISTANCE so it can be tuned without code changes. Average
# linkage pairs naturally with the cosine metric.
CLUSTER_METHOD = "average"
CLUSTER_METRIC = "cosine"
# Cap clusters so retrieval stays bounded regardless of history size.
MAX_CLUSTERS = 5


def cluster_labels(vectors) -> np.ndarray:
    """Assign each embedding an interest-cluster label (1-based), capped at
    MAX_CLUSTERS. Shared by `cluster_interests` (for retrieval centroids) and the
    "Your data" page (to show which watches fall in which interest)."""
    arr = np.asarray(vectors, dtype=np.float32)
    if arr.shape[0] == 0:
        return np.empty(0, dtype=int)
    if arr.shape[0] <= 2:
        return np.ones(arr.shape[0], dtype=int)

    z = linkage(arr, method=CLUSTER_METHOD, metric=CLUSTER_METRIC)
    labels = fcluster(z, t=config.CLUSTER_DISTANCE, criterion="distance")
    if np.unique(labels).size > MAX_CLUSTERS:
        labels = fcluster(z, t=MAX_CLUSTERS, criterion="maxclust")
    return labels


def cluster_interests(vectors: list[list[float]]) -> list[tuple[list[float], float]]:
    """Group watch embeddings into interest centroids.

    Returns a list of (centroid_vector, weight) where weight is the fraction of
    watches in that cluster — bigger interests get more of the result budget.
    Falls back to a single mean centroid for tiny histories.
    """
    arr = np.asarray(vectors, dtype=np.float32)
    if arr.shape[0] == 0:
        return []
    if arr.shape[0] <= 2:
        return [(_normalize(arr.mean(axis=0)).tolist(), 1.0)]

    labels = cluster_labels(arr)
    total = arr.shape[0]
    out: list[tuple[list[float], float]] = []
    for label in np.unique(labels):
        members = arr[labels == label]
        centroid = _normalize(members.mean(axis=0))
        out.append((centroid.tolist(), members.shape[0] / total))
    # Largest interests first.
    out.sort(key=lambda c: c[1], reverse=True)
    # Drop interests too light to be a real taste (a single stray watch), so they
    # don't earn a centroid and pull a whole cluster of off-topic recs. Always
    # keep the largest so a profile of all-distinct watches still retrieves.
    kept = [c for c in out if c[1] >= config.CLUSTER_MIN_WEIGHT]
    return kept or out[:1]


def _normalize(v: np.ndarray) -> np.ndarray:
    norm = np.linalg.norm(v)
    return v / norm if norm else v
