// src/pages/Groups.jsx
// Group management: list, create, and manage groups
import { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { getGroups, createGroup, deleteGroup } from '../services/groupService';
import { useAuth } from '../context/AuthContext';
import GroupCard from '../components/GroupCard';
import ConfirmModal from '../components/ConfirmModal';
import LoadingSpinner from '../components/LoadingSpinner';
import { Users2, PlusCircle, UserPlus, X, AlertCircle, Copy, Check } from 'lucide-react';
import './Groups.css';

function Groups({ onToast }) {
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const [groups, setGroups] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(() => searchParams.get('create') === 'true');
  const [deleteModalGroupId, setDeleteModalGroupId] = useState(null);
  const [copiedUserId, setCopiedUserId] = useState(false);

  // Form states
  const [name, setName] = useState('');
  const [memberInputs, setMemberInputs] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  const fetchGroups = async () => {
    try {
      setLoading(true);
      const res = await getGroups();
      setGroups(res.data.data || []);
    } catch (err) {
      console.error('Failed to load groups:', err);
      onToast?.('Could not load groups. Please retry.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchGroups();
  }, []);

  const handleCreateGroup = async (e) => {
    e.preventDefault();
    setFormError('');

    if (!name.trim()) {
      setFormError('Group name is required.');
      return;
    }

    // Split User IDs (or fallback emails) by comma or newline
    const tokens = memberInputs
      .split(/[\n,]/)
      .map((t) => t.trim())
      .filter((t) => Boolean(t) && t !== user?._id && t.toLowerCase() !== user?.email?.toLowerCase());

    const memberIds = tokens.filter((t) => !t.includes('@'));
    const memberEmails = tokens.filter((t) => t.includes('@'));

    setIsSubmitting(true);
    try {
      await createGroup({
        name: name.trim(),
        memberIds,
        memberEmails,
      });
      onToast?.(`Group "${name}" created successfully!`, 'success');
      setName('');
      setMemberInputs('');
      setShowCreate(false);
      fetchGroups();
    } catch (err) {
      const msg = err.response?.data?.message || 'Failed to create group.';
      setFormError(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConfirmDeleteGroup = async () => {
    if (!deleteModalGroupId) return;
    try {
      await deleteGroup(deleteModalGroupId);
      onToast?.('Group deleted successfully.', 'info');
      fetchGroups();
    } catch (err) {
      const msg = err.response?.data?.message || 'Failed to delete group.';
      onToast?.(msg, 'error');
    } finally {
      setDeleteModalGroupId(null);
    }
  };

  const handleCopyUserId = async () => {
    if (!user?._id) return;
    try {
      await navigator.clipboard?.writeText(user._id);
      setCopiedUserId(true);
      setTimeout(() => setCopiedUserId(false), 2000);
      onToast?.('User ID copied to clipboard.', 'info');
    } catch {
      onToast?.('Could not copy User ID. Please copy it manually.', 'error');
    }
  };

  return (
    <div className="container">
      {/* Page Header */}
      <div className="page-header">
        <div>
          <h1 className="page-title">Your <em style={{ fontFamily: 'var(--font-serif)', fontWeight: 400 }}>people</em></h1>
          <p className="page-subtitle">
            Trips, flatmates and friends — without the awkward math
          </p>
        </div>

        <button className="btn-primary" onClick={() => setShowCreate(!showCreate)}>
          {showCreate ? (
            <>
              <X size={16} />
              <span>Close Form</span>
            </>
          ) : (
            <>
              <PlusCircle size={16} />
              <span>Start a group</span>
            </>
          )}
        </button>
      </div>

      {/* Create Group Form Card */}
      {showCreate && (
        <section className="section-card form-reveal" aria-label="Create group form">
          <div className="card-title">
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <UserPlus size={18} color="var(--accent)" />
              <span>Start something together</span>
            </div>
            <button className="btn-ghost btn-sm" onClick={() => setShowCreate(false)} aria-label="Close">
              <X size={16} />
            </button>
          </div>

          {formError && (
            <div className="form-alert error">
              <AlertCircle size={16} />
              <span>{formError}</span>
            </div>
          )}

          <form onSubmit={handleCreateGroup} className="groups-create-form">
            <div className="form-group" style={{ marginBottom: '1.25rem' }}>
              <label htmlFor="group-name">Group Name</label>
              <input
                id="group-name"
                type="text"
                className="group-name-input"
                placeholder="e.g. Goa Trip 2026, Flat 402 Expenses, Weekend Outing"
                value={name}
                onChange={(e) => setName(e.target.value)}
                autoFocus
              />
            </div>

            <div className="form-group" style={{ marginBottom: '1.25rem' }}>
              <label htmlFor="group-members">
                Add Friends (Email or User ID)
              </label>
              <textarea
                id="group-members"
                className="group-members-textarea"
                rows="3"
                placeholder="Enter friend email addresses or User IDs"
                value={memberInputs}
                onChange={(e) => setMemberInputs(e.target.value)}
              />
              <span className="form-hint">
                You can add friends using their registered email address or User ID. Separate multiple entries with commas.
              </span>
              <span className="form-hint" style={{ marginTop: '0.15rem' }}>
                You (<code>{user?._id}</code>) will automatically be added as the group administrator.
              </span>
            </div>

            <div className="form-actions">
              <button type="submit" className="btn-primary" disabled={isSubmitting}>
                {isSubmitting ? 'Creating Group…' : 'Create Group'}
              </button>
              <button type="button" className="btn-secondary" onClick={() => setShowCreate(false)}>
                Cancel
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Groups Directory Grid */}
      <section aria-label="All user groups">
        {loading ? (
          <LoadingSpinner size="md" />
        ) : groups.length === 0 ? (
          <div className="section-card">
            <div className="empty-state groups-empty-state">
              <Users2 className="empty-state-icon" />
              <p className="groups-empty-heading">
                No groups yet. Start one with your flatmates, trip crew or friends and stop doing math in your head.
              </p>
              <span className="empty-state-sub groups-empty-sub">
                Create a group above or share your User ID with a friend so they can add you to their group.
              </span>

              {user?._id && (
                <div className="groups-empty-userid-row">
                  <span className="groups-userid-label">Your User ID:</span>
                  <code className="groups-userid-code">{user._id}</code>
                  <button
                    type="button"
                    className={`groups-copy-btn ${copiedUserId ? 'copied' : ''}`}
                    onClick={handleCopyUserId}
                    aria-label="Copy User ID"
                  >
                    {copiedUserId ? <Check size={13} /> : <Copy size={13} />}
                    <span>{copiedUserId ? 'Copied!' : 'Copy'}</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="groups-grid">
            {groups.map((group) => (
              <GroupCard
                key={group._id}
                group={group}
                currentUserId={user?._id}
                onDelete={(id) => setDeleteModalGroupId(id)}
              />
            ))}
          </div>
        )}
      </section>

      {/* Accessible Confirmation Modal for Delete */}
      <ConfirmModal
        isOpen={Boolean(deleteModalGroupId)}
        title="Delete Expense Group"
        message="Are you sure you want to delete this group? All recorded expenses and settlement calculations for this group will be permanently removed."
        confirmText="Delete Group"
        onConfirm={handleConfirmDeleteGroup}
        onCancel={() => setDeleteModalGroupId(null)}
      />
    </div>
  );
}

export default Groups;
