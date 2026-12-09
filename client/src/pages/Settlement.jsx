// src/pages/Settlement.jsx
// Group Settlement & Debt Simplification screen
import { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { getGroups, getGroupSettlement, getGroup } from '../services/groupService';
import SettlementList from '../components/SettlementList';
import LoadingSpinner from '../components/LoadingSpinner';
import {
  Scale,
  Users2,
  ChevronRight,
  Layers,
  PlusCircle,
  ReceiptText,
  RotateCw,
} from 'lucide-react';
import './Settlement.css';

function Settlement({ onToast }) {
  const { id: routeGroupId } = useParams();
  const navigate = useNavigate();

  const [groups, setGroups] = useState([]);
  const [groupsLoading, setGroupsLoading] = useState(true);
  const [groupsError, setGroupsError] = useState('');
  const [selectedGroupId, setSelectedGroupId] = useState(routeGroupId || '');
  const [currentGroup, setCurrentGroup] = useState(null);
  const [settlementData, setSettlementData] = useState(null);
  const [settlementLoading, setSettlementLoading] = useState(false);

  // 1. Fetch user's groups on mount / route change
  const fetchGroupsList = useCallback(async () => {
    try {
      setGroupsLoading(true);
      setGroupsError('');
      const res = await getGroups();
      const grps = res.data.data || [];
      setGroups(grps);

      if (routeGroupId) {
        setSelectedGroupId(routeGroupId);
      } else if (grps.length > 0) {
        setSelectedGroupId((prev) =>
          prev && grps.some((g) => g._id === prev) ? prev : grps[0]._id
        );
      } else {
        setSelectedGroupId('');
        setCurrentGroup(null);
        setSettlementData(null);
      }
    } catch (err) {
      console.error('Failed to load groups list:', err);
      const msg = err.response?.data?.message || 'Could not load your groups. Please retry.';
      setGroupsError(msg);
      onToast?.(msg, 'error');
    } finally {
      setGroupsLoading(false);
    }
  }, [routeGroupId, onToast]);

  useEffect(() => {
    fetchGroupsList();
  }, [fetchGroupsList]);

  // 2. Load settlement data whenever an active group ID is available
  const loadSettlement = useCallback(async (gId) => {
    if (!gId) {
      setSettlementLoading(false);
      return;
    }
    try {
      setSettlementLoading(true);
      const [grpRes, setRes] = await Promise.all([
        getGroup(gId),
        getGroupSettlement(gId),
      ]);
      setCurrentGroup(grpRes.data.data);
      setSettlementData(setRes.data.data);
    } catch (err) {
      console.error('Failed to load settlement:', err);
      setSettlementData(null);
      onToast?.('Could not calculate group settlement.', 'error');
    } finally {
      setSettlementLoading(false);
    }
  }, [onToast]);

  useEffect(() => {
    const activeId = routeGroupId || selectedGroupId;
    if (activeId) {
      loadSettlement(activeId);
    }
  }, [routeGroupId, selectedGroupId, loadSettlement]);

  const handleGroupSelectChange = (e) => {
    const newId = e.target.value;
    setSelectedGroupId(newId);
    navigate(`/groups/${newId}/settlement`);
  };

  // Build member lookup map for SettlementList
  const memberMap = {};
  if (currentGroup?.members) {
    currentGroup.members.forEach((m) => {
      memberMap[m._id] = m;
    });
  }

  const isLoading = groupsLoading || settlementLoading;

  return (
    <div className="container">
      {/* Page Header */}
      <div className="page-header">
        <div>
          <h1 className="page-title">
            Settle <em style={{ fontFamily: 'var(--font-serif)', fontWeight: 400 }}>up</em>
          </h1>
          <p className="page-subtitle">
            A simple, fair way to get everyone square
          </p>
        </div>

        {!groupsLoading && groups.length > 0 && (
          <div className="group-switcher-wrapper">
            <span className="switcher-label">
              <Layers size={15} />
              <span>Active Group:</span>
            </span>
            <select
              id="group-select"
              value={routeGroupId || selectedGroupId}
              onChange={handleGroupSelectChange}
              className="group-switcher-select"
            >
              {groups.map((g) => (
                <option key={g._id} value={g._id}>
                  {g.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* State 1: Loading */}
      {isLoading ? (
        <LoadingSpinner fullPage={true} size="lg" />
      ) : groupsError ? (
        <div className="section-card settlement-empty-card">
          <div className="settlement-empty-state">
            <div className="settlement-empty-illustration error" aria-hidden="true">
              <div className="illus-badge-main">
                <Scale size={30} />
              </div>
            </div>
            <h2 className="settlement-empty-title">Could not load settlements</h2>
            <p className="settlement-empty-desc">{groupsError}</p>
            <button type="button" className="btn-primary" onClick={fetchGroupsList}>
              <RotateCw size={16} />
              <span>Try Again</span>
            </button>
          </div>
        </div>
      ) : groups.length === 0 && !routeGroupId ? (
        /* State 2: No Groups Yet */
        <div className="section-card settlement-empty-card">
          <div className="settlement-empty-state">
            <div className="settlement-empty-illustration" aria-hidden="true">
              <span className="illus-orb orb-lilac" />
              <span className="illus-orb orb-lime" />
              <div className="illus-badge-main">
                <Users2 size={30} />
              </div>
              <div className="illus-badge-mini left">
                <ReceiptText size={15} />
              </div>
              <div className="illus-badge-mini right">
                <Scale size={15} />
              </div>
            </div>

            <h2 className="settlement-empty-title">No Groups Yet!</h2>
            <p className="settlement-empty-desc">
              You haven&apos;t created or joined any groups yet. Create a group or join an
              existing one to start managing shared expenses and settling balances.
            </p>

            <div className="settlement-empty-actions">
              <Link to="/groups?create=true" className="btn-primary">
                <PlusCircle size={17} />
                <span>Create Your First Group</span>
              </Link>
            </div>

            <p className="settlement-empty-hint">
              Already splitting with friends? Share your SettleUp ID from your{' '}
              <Link to="/profile" className="settlement-inline-link">
                Profile
              </Link>{' '}
              so they can add you to their group.
            </p>
          </div>
        </div>
      ) : !settlementData ? (
        <div className="section-card settlement-empty-card">
          <div className="settlement-empty-state">
            <div className="settlement-empty-illustration" aria-hidden="true">
              <div className="illus-badge-main">
                <Scale size={30} />
              </div>
            </div>
            <h2 className="settlement-empty-title">Select a Group</h2>
            <p className="settlement-empty-desc">
              Choose one of your groups above to inspect balances and calculate optimal repayments.
            </p>
          </div>
        </div>
      ) : (
        /* State 3: Groups Exist & Settlement Loaded */
        <div>
          {/* Active Group Banner Bar */}
          <div className="settlement-group-bar">
            <div className="settlement-bar-left">
              <span className="group-bar-badge">Selected Group</span>
              <h2 className="group-bar-name">{currentGroup?.name}</h2>
              <span className="group-bar-meta">
                {currentGroup?.members?.length} members • {settlementData?.totalExpenses || 0} recorded expenses
              </span>
            </div>

            <Link to={`/groups/${currentGroup?._id}`} className="btn-secondary btn-sm">
              <span>View Group Expenses</span>
              <ChevronRight size={14} />
            </Link>
          </div>

          <SettlementList
            netBalances={settlementData.netBalances}
            transactions={settlementData.transactions || settlementData.settlementPlan || []}
            paymentHistory={settlementData.paymentHistory || []}
            memberMap={memberMap}
            onToast={onToast}
            groupId={selectedGroupId || routeGroupId}
            onRefresh={() => loadSettlement(selectedGroupId || routeGroupId)}
          />
        </div>
      )}
    </div>
  );
}

export default Settlement;
